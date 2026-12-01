import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import { writingExercises, writingSubmissions } from "@/db/schema";
import { POST as createExercise, GET as listExercises } from "@/app/api/writing/exercises/route";
import {
  POST as submitWriting,
  GET as listSubmissions,
} from "@/app/api/writing/submissions/route";
import {
  EVALUATION_CATEGORIES,
  buildPrompts,
  evaluateWriting,
  parseEvaluation,
} from "@/services/ai/writingEvaluation";
import {
  AiResponseError,
  AiUnavailableError,
  chatJson,
  describeAiStatus,
} from "@/services/ai/provider";
import { segmentText, type Correction } from "@/modules/writing-listening/story/StoryFeedback";
import { WRITING_TEMPLATES, templatesForLevel } from "@/modules/writing-listening/story/templates";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");

function jsonRequest(url: string, body: unknown, method = "POST"): NextRequest {
  return new NextRequest(
    new Request(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function createExerciseViaApi(overrides: Record<string, unknown> = {}) {
  const response = await createExercise(
    jsonRequest("http://localhost/api/writing/exercises", {
      cefrLevel: "A1",
      topic: "A day in your life",
      taskType: "personal_experience",
      grammarFocus: ["Present tense"],
      targetVocabulary: ["aufstehen"],
      minWords: 40,
      maxWords: 80,
      instructions: "Describe a normal day.",
      templateKey: "a1-day",
      ...overrides,
    }),
  );
  return response;
}

describe("exercise creation", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("creates an exercise from a template brief", async () => {
    const response = await createExerciseViaApi();
    expect(response.status).toBe(201);
    const data = (await response.json()) as { exercise: { id: string; source: string; grammarFocus: string[] } };
    expect(data.exercise.id).toMatch(/^wex-/);
    expect(data.exercise.source).toBe("template");
    expect(data.exercise.grammarFocus).toContain("Present tense");
  });

  it("stores a custom brief as source 'custom'", async () => {
    const response = await createExerciseViaApi({ templateKey: undefined });
    const data = (await response.json()) as { exercise: { source: string } };
    expect(data.exercise.source).toBe("custom");
  });

  it("rejects an invalid CEFR level", async () => {
    const response = await createExerciseViaApi({ cefrLevel: "Z9" });
    expect(response.status).toBe(400);
  });

  it("rejects a maximum below the minimum word count", async () => {
    const response = await createExerciseViaApi({ minWords: 100, maxWords: 50 });
    expect(response.status).toBe(400);
  });

  it("rejects a missing topic", async () => {
    const response = await createExerciseViaApi({ topic: "" });
    expect(response.status).toBe(400);
  });

  it("lists exercises, optionally filtered by level", async () => {
    await createExerciseViaApi();
    const all = await listExercises(
      new NextRequest(new Request("http://localhost/api/writing/exercises")),
    );
    const data = (await all.json()) as { exercises: unknown[] };
    expect(data.exercises).toHaveLength(1);

    const filtered = await listExercises(
      new NextRequest(new Request("http://localhost/api/writing/exercises?level=C2")),
    );
    expect(((await filtered.json()) as { exercises: unknown[] }).exercises).toHaveLength(0);
  });

  it("provides predefined templates for every level", () => {
    for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"]) {
      expect(templatesForLevel(level).length).toBeGreaterThan(0);
    }
    expect(WRITING_TEMPLATES.length).toBeGreaterThanOrEqual(5);
    for (const template of WRITING_TEMPLATES) {
      expect(template.topic.length).toBeGreaterThan(0);
      expect(template.instructions.length).toBeGreaterThan(0);
      expect(template.minWords).toBeLessThan(template.maxWords);
      expect(template.levels.length).toBeGreaterThan(0);
    }
  });
});

describe("draft autosave and recovery", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("creates a draft, updates it in place and preserves the text", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;

    const first = await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "draft",
        exerciseId,
        text: "Ich stehe früh auf und gehe zur Arbeit.",
      }),
    );
    expect(first.status).toBe(201);
    const firstData = (await first.json()) as { submission: { id: string; status: string; wordCount: number } };
    expect(firstData.submission.status).toBe("draft");
    expect(firstData.submission.wordCount).toBe(
      "Ich stehe früh auf und gehe zur Arbeit.".split(/\s+/).length,
    );

    const second = await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "draft",
        exerciseId,
        text: "Ich stehe früh auf, frühstücks und gehe zur Arbeit.",
      }),
    );
    const secondData = (await second.json()) as { submission: { id: string; originalText: string } };
    expect(secondData.submission.id).toBe(firstData.submission.id);
    expect(secondData.submission.originalText).toContain("frühstücks");

    const rows = getDb().select().from(writingSubmissions).all();
    expect(rows).toHaveLength(1);
  });

  it("rejects an empty submission", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;
    const response = await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "draft",
        exerciseId,
        text: "   ",
      }),
    );
    expect(response.status).toBe(400);
  });
});

describe("AI evaluation parsing", () => {
  const valid = {
    overall: 78,
    categories: [
      { category: "grammar", score: 70, comment: "Two verb-form errors." },
      { category: "spelling", score: 90, comment: "Mostly correct." },
      { category: "not_a_category", score: 10, comment: "ignored" },
    ],
    strengths: ["Clear structure"],
    weaknesses: ["Word order in one clause"],
    recommendations: ["Review subordinate clauses"],
    grammarLessons: ["Subordinate clauses with weil"],
    vocabulary: ["aufstehen", "abends"],
    corrections: [
      {
        original: "Ich gehe nach Haus",
        suggestion: "Ich gehe nach Hause",
        category: "case",
        explanation: "Nach takes the dative.",
        germanExample: "Ich gehe nach Hause.",
        kind: "error",
      },
      {
        original: "sehr gut",
        suggestion: "ausgezeichnet",
        category: "register",
        explanation: "A more varied alternative.",
        germanExample: "Das ist ausgezeichnet.",
        kind: "style",
      },
      { original: "", suggestion: "x", category: "y", explanation: "", germanExample: "", kind: "error" },
    ],
    correctedText: "Ich gehe nach Hause.",
    summary: "Solid work with a few case errors.",
  };

  it("parses a well-formed response and clamps scores", () => {
    const evaluation = parseEvaluation(JSON.stringify(valid), "test", "model-x");
    expect(evaluation.overall).toBe(78);
    expect(evaluation.categories).toHaveLength(2); // unknown category dropped
    expect(evaluation.categories[0].category).toBe("grammar");
    expect(evaluation.strengths).toEqual(["Clear structure"]);
    expect(evaluation.corrections).toHaveLength(2); // empty original dropped
    expect(evaluation.corrections[0].kind).toBe("error");
    expect(evaluation.corrections[1].kind).toBe("style");
    expect(evaluation.correctedText).toContain("Hause");
    expect(evaluation.provider).toBe("test");
    expect(evaluation.model).toBe("model-x");
  });

  it("clamps out-of-range and non-numeric scores", () => {
    const messy = {
      ...valid,
      overall: 250,
      categories: [{ category: "grammar", score: -5, comment: "" }],
      corrections: [],
    };
    const evaluation = parseEvaluation(JSON.stringify(messy), "p", "m");
    expect(evaluation.overall).toBe(100);
    expect(evaluation.categories[0].score).toBe(0);
  });

  it("rejects a response without an overall score", () => {
    expect(() => parseEvaluation(JSON.stringify({ categories: [] }), "p", "m")).toThrow(
      AiResponseError,
    );
  });

  it("rejects a response without any category scores", () => {
    expect(() =>
      parseEvaluation(JSON.stringify({ overall: 50, categories: [] }), "p", "m"),
    ).toThrow(AiResponseError);
  });

  it("rejects malformed JSON", () => {
    expect(() => parseEvaluation("not json at all", "p", "m")).toThrow(AiResponseError);
    expect(() => parseEvaluation("```json\n{broken", "p", "m")).toThrow(AiResponseError);
  });

  it("exposes the nine evaluation categories", () => {
    expect(EVALUATION_CATEGORIES).toHaveLength(9);
    expect(EVALUATION_CATEGORIES).toContain("coherence");
    expect(EVALUATION_CATEGORIES).toContain("register");
  });

  it("builds a prompt containing the assignment and the learner's text", () => {
    const { system, user } = buildPrompts(
      {
        cefrLevel: "B1",
        topic: "City or countryside",
        taskType: "opinion",
        grammarFocus: ["Subordinate clauses"],
        targetVocabulary: ["vergleichlich"],
        minWords: 80,
        maxWords: 140,
        instructions: "Give two reasons.",
      },
      "Ich finde die Stadt besser, weil es mehr gibt.",
    );
    expect(system).toContain("JSON");
    expect(user).toContain("CEFR level: B1");
    expect(user).toContain("City or countryside");
    expect(user).toContain("Subordinate clauses");
    expect(user).toContain("Actual word count:");
    expect(user).toContain("Ich finde die Stadt besser");
  });
});

describe("AI availability and failure recovery", () => {
  let testDb: TestDatabase;
  const savedKey = process.env.AI_API_KEY;

  beforeEach(() => {
    testDb = createTestDatabase();
    delete process.env.AI_API_KEY;
  });
  afterEach(() => {
    if (savedKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = savedKey;
  });

  it("reports that no provider is configured and never exposes a key", () => {
    const status = describeAiStatus();
    expect(status.configured).toBe(false);
    expect(JSON.stringify(status)).not.toMatch(/api[_-]?key/i);
  });

  it("fails loudly instead of fabricating an evaluation", async () => {
    await expect(
      evaluateWriting(
        {
          cefrLevel: "A1",
          topic: "Test",
          taskType: "story",
          grammarFocus: [],
          targetVocabulary: [],
          minWords: null,
          maxWords: null,
          instructions: null,
        },
        "Ein Satz auf Deutsch.",
      ),
    ).rejects.toBeInstanceOf(AiUnavailableError);

    await expect(chatJson("system", "user")).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("preserves the submitted text when evaluation is unavailable", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;
    const text = "Ich stehe früh auf und gehe zur Arbeit.";

    const response = await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "evaluate",
        exerciseId,
        text,
      }),
    );

    expect(response.status).toBe(503);
    const data = (await response.json()) as { error: string; preserved: boolean };
    expect(data.preserved).toBe(true);
    expect(data.error).toMatch(/AI provider|configured/i);

    const rows = getDb().select().from(writingSubmissions).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].status).toBe("failed");
    expect(rows[0].originalText).toBe(text);
    expect(rows[0].error).toBeTruthy();
    expect(rows[0].overallScore).toBeNull();
  });

  it("lists submissions with their failure status", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;
    await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "draft",
        exerciseId,
        text: "Ein zweiter Satz.",
      }),
    );

    const response = await listSubmissions(
      new NextRequest(new Request("http://localhost/api/writing/submissions")),
    );
    const data = (await response.json()) as {
      submissions: Array<{ status: string; originalText: string }>;
      ai: { configured: boolean };
    };
    expect(data.submissions).toHaveLength(1);
    expect(data.submissions[0].status).toBe("draft");
    expect(data.submissions[0].originalText).toBe("Ein zweiter Satz.");
    expect(data.ai.configured).toBe(false);
  });
});

describe("correction navigation", () => {
  it("segments the text at each correction", () => {
    const corrections: Correction[] = [
      {
        original: "nach Haus",
        suggestion: "nach Hause",
        category: "case",
        explanation: "Dative.",
        germanExample: "Ich gehe nach Hause.",
        kind: "error",
      },
      {
        original: "sehr gut",
        suggestion: "ausgezeichnet",
        category: "register",
        explanation: "Variety.",
        germanExample: "Das ist ausgezeichnet.",
        kind: "style",
      },
    ];

    const segments = segmentText("Ich gehe nach Haus mit sehr gutem Wetter.", corrections);
    const marked = segments.filter((segment) => segment.correction);
    expect(marked).toHaveLength(2);
    expect(marked[0].text).toBe("nach Haus");
    expect(marked[1].text).toBe("sehr gut");
    expect(segments.map((segment) => segment.text).join("")).toBe(
      "Ich gehe nach Haus mit sehr gutem Wetter.",
    );
    expect(marked[0].correction!.kind).toBe("error");
    expect(marked[1].correction!.kind).toBe("style");
  });

  it("skips corrections whose original text is not in the submission", () => {
    const corrections: Correction[] = [
      {
        original: "gar nicht vorhanden",
        suggestion: "anders",
        category: "x",
        explanation: "",
        germanExample: "",
        kind: "error",
      },
    ];
    const segments = segmentText("Nur ein Satz.", corrections);
    expect(segments.every((segment) => segment.correction === null)).toBe(true);
    expect(segments.map((segment) => segment.text).join("")).toBe("Nur ein Satz.");
  });
});

describe("story writing migrations", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(13);
  });

  it("creates the exercise and submission tables with indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining(["writing_exercises", "writing_submissions"]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const names = indexes.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "idx_writing_exercises_level",
        "idx_writing_submissions_exercise",
        "idx_writing_submissions_status",
      ]),
    );
  });

  it("keeps existing data when the writing tables are added", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;

    const before = getDb().select().from(writingExercises).all().length;
    expect(before).toBe(1);

    const { reopenDatabase } = await import("./helpers/testDb");
    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(writingExercises).all()).toHaveLength(before);
    expect(getDb().select().from(writingSubmissions).all()).toHaveLength(0);
    expect(exerciseId).toMatch(/^wex-/);
  });

  it("cascades submissions when an exercise is deleted", async () => {
    const created = await createExerciseViaApi();
    const exerciseId = ((await created.json()) as { exercise: { id: string } }).exercise.id;
    await submitWriting(
      jsonRequest("http://localhost/api/writing/submissions", {
        action: "draft",
        exerciseId,
        text: "Text.",
      }),
    );
    expect(getDb().select().from(writingSubmissions).all()).toHaveLength(1);

    getDb()
      .delete(writingExercises)
      .where(sql`id = ${exerciseId}`)
      .run();
    expect(getDb().select().from(writingSubmissions).all()).toHaveLength(0);
  });
});
