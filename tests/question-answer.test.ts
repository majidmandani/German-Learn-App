import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations, ValidationError } from "@/db";
import { qaAttempts, qaSessions } from "@/db/schema";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import {
  cefrForWordCount,
  isQuestion,
  routeTopic,
  QA_TOPICS,
} from "@/qa/questions";
import {
  buildQaPrompt,
  evaluateAnswer,
  parseQaEvaluation,
  QA_CATEGORIES,
} from "@/services/ai/qaEvaluation";
import { AiResponseError, AiUnavailableError, describeAiStatus } from "@/services/ai/provider";
import {
  finishSession,
  getQaStats,
  getSession,
  listSessions,
  pickQuestion,
  recordEvaluation,
  startSession,
  submitAnswer,
} from "@/data/repositories/qaRepo";
import { POST as qaPost, GET as qaGet } from "@/app/api/qa/route";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
// Questions come from the cached phrasebook, not from dictionary headwords
// (no German headword in the dataset ends with "?"), so these tests use the
// general dictionary fixture for any test that needs dictionary rows.
const QUESTIONS = SAMPLE;

function jsonRequest(url: string, body: unknown): NextRequest {
  return new NextRequest(
    new Request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

const VALID_EVALUATION = {
  overall: 82,
  quality: "acceptable",
  categories: [
    { category: "grammar", score: 80, comment: "Minor article error." },
    { category: "relevance", score: 95, comment: "Answers the question." },
    { category: "nonsense", score: 10, comment: "dropped" },
  ],
  correctedAnswer: "Ich arbeite als Ingenieur.",
  explanation: "Good answer; watch the article.",
  corrections: [
    { original: "ich arbeiten", suggestion: "ich arbeite", explanation: "Verb conjugation." },
    { original: "", suggestion: "x", explanation: "dropped" },
  ],
  grammarLessons: ["Present tense"],
  vocabulary: ["Ingenieur"],
};

describe("question sourcing", () => {
  it("recognises genuine German questions only", () => {
    expect(isQuestion("Wie komme ich zum Bahnhof?")).toBe(true);
    expect(isQuestion("Wo wohnst du?")).toBe(true);
    expect(isQuestion("Haus")).toBe(false);
    expect(isQuestion("Ja?")).toBe(false); // too short
    expect(isQuestion("-ade?")).toBe(false); // does not start with a letter
  });

  it("derives a CEFR band from question length (documented curriculum rule)", () => {
    expect(cefrForWordCount(2)).toBe("A1");
    expect(cefrForWordCount(5)).toBe("A2");
    expect(cefrForWordCount(8)).toBe("B1");
    expect(cefrForWordCount(11)).toBe("B2");
    expect(cefrForWordCount(20)).toBe("C1");
  });

  it("routes a question to a topic by keyword and falls back to everyday", () => {
    expect(routeTopic("Wo ist der Bahnhof?", []).slug).toBe("travel-directions");
    expect(routeTopic("Wie viel kostet das?", []).slug).toBe("shopping-services");
    expect(routeTopic("Hallo, wie geht es dir?", []).slug).toBe("everyday");
    expect(routeTopic("Blah blah", []).slug).toBe("everyday");
    expect(QA_TOPICS.length).toBeGreaterThanOrEqual(11);
  });
});

describe("question selection and sessions", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
  });
  afterEach(() => testDb.cleanup());

  it("selects a real German question with its reference and metadata", () => {
    const question = pickQuestion("A1", 0)!;
    expect(question).not.toBeNull();
    expect(question.question.trim().endsWith("?")).toBe(true);
    expect(question.cefrLevel).toMatch(/^[A-C][12]$/);
    expect(question.topic.length).toBeGreaterThan(0);
    expect(question.difficulty).toBeGreaterThanOrEqual(1);
    expect(question.reference.length).toBeGreaterThan(0);
    expect(question.sourceLicense).toContain("CC BY-SA");
  });

  it("sequences questions deterministically without repeating within a session", () => {
    const first = pickQuestion("A1", 0)!;
    const second = pickQuestion("A1", 1)!;
    expect(first.id).not.toBe(second.id);
    // The same position always yields the same question (restorable sessions).
    expect(pickQuestion("A1", 0)!.id).toBe(first.id);
  });

  it("rejects an invalid CEFR level", () => {
    expect(() => pickQuestion("Z9", 0)).toThrow(ValidationError);
  });

  it("returns null when the question source file is unavailable", () => {
    const previous = process.env.PHRASEBOOK_PATH;
    process.env.PHRASEBOOK_PATH = "/nonexistent/phrasebook.wiki";
    try {
      expect(pickQuestion("A1", 0)).toBeNull();
      expect(startSession({ cefrLevel: "A1" })).toBeNull();
    } finally {
      if (previous === undefined) delete process.env.PHRASEBOOK_PATH;
      else process.env.PHRASEBOOK_PATH = previous;
    }
  });

  it("never returns questions from an unrelated dataset", async () => {
    const empty = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const question = pickQuestion("A1", 0);
    // Questions come from the licensed phrasebook, not from dictionary headwords.
    expect(question).not.toBeNull();
    expect(question!.question).toContain("?");
    expect(question!.sourceLicense).toContain("CC BY-SA");
    empty.cleanup();
  });

  it("starts a session and restores it after a restart", () => {
    const view = startSession({ cefrLevel: "A1" })!;
    expect(view.session.status).toBe("in_progress");
    expect(view.session.position).toBe(0);
    expect(view.session.questionCount).toBe(5);
    expect(view.question).not.toBeNull();

    reopenDatabase(testDb.filePath);

    const restored = getSession(view.session.id);
    expect(restored.session.position).toBe(0);
    expect(restored.question!.id).toBe(view.question!.id);
    expect(restored.completed).toBe(false);
  });
});

describe("answer submission", () => {
  let testDb: TestDatabase;
  let sessionId: string;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
    sessionId = startSession({ cefrLevel: "A1" })!.session.id;
  });
  afterEach(() => testDb.cleanup());

  it("stores the written answer and advances the session", () => {
    const stored = submitAnswer({ sessionId, answer: "Ich wohne in Berlin." });
    expect(stored.session.position).toBe(1);
    expect(stored.completed).toBe(false);
    expect(stored.nextQuestion).not.toBeNull();

    const rows = getDb().select().from(qaAttempts).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].answer).toBe("Ich wohne in Berlin.");
    expect(rows[0].status).toBe("submitted");
    expect(rows[0].question).toBe(stored.question.question);
    expect(rows[0].referenceJson).toBeTruthy();
  });

  it("rejects an empty answer and an unknown session", () => {
    expect(() => submitAnswer({ sessionId, answer: "   " })).toThrow(ValidationError);
    expect(() => submitAnswer({ sessionId: "missing", answer: "Hallo" })).toThrow();
  });

  it("completes after the last question and refuses further answers", () => {
    for (let index = 0; index < 5; index += 1) {
      submitAnswer({ sessionId, answer: `Antwort ${index}` });
    }
    const view = getSession(sessionId);
    expect(view.completed).toBe(true);
    expect(view.session.status).toBe("completed");
    expect(view.session.position).toBe(5);
    expect(view.question).toBeNull();

    expect(() => submitAnswer({ sessionId, answer: "noch eine" })).toThrow(ValidationError);
  });

  it("can be exited without discarding submitted answers", () => {
    submitAnswer({ sessionId, answer: "Erste Antwort" });
    const finished = finishSession(sessionId);
    expect(finished.status).toBe("exited");
    expect(getDb().select().from(qaAttempts).all()).toHaveLength(1);
    expect(() => submitAnswer({ sessionId, answer: "später" })).toThrow(ValidationError);
  });

  it("persists sessions and answers across a restart", () => {
    submitAnswer({ sessionId, answer: "Ich komme aus Deutschland." });
    const before = getSession(sessionId);

    reopenDatabase(testDb.filePath);

    const after = getSession(sessionId);
    expect(after.session.position).toBe(before.session.position);
    expect(getDb().select().from(qaAttempts).all()).toHaveLength(1);
    expect(listSessions()).toHaveLength(1);
  });
});

describe("AI evaluation", () => {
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

  it("parses a well-formed evaluation and clamps scores", () => {
    const evaluation = parseQaEvaluation(JSON.stringify(VALID_EVALUATION), "test", "m1");
    expect(evaluation.overall).toBe(82);
    expect(evaluation.quality).toBe("acceptable");
    expect(evaluation.categories).toHaveLength(2); // unknown category dropped
    expect(evaluation.corrections).toHaveLength(1); // empty original dropped
    expect(evaluation.correctedAnswer).toContain("Ingenieur");
    expect(evaluation.grammarLessons).toEqual(["Present tense"]);
    expect(evaluation.provider).toBe("test");
  });

  it("normalises an unknown quality and clamps out-of-range scores", () => {
    const evaluation = parseQaEvaluation(
      JSON.stringify({ ...VALID_EVALUATION, overall: 400, quality: "made-up" }),
      "p",
      "m",
    );
    expect(evaluation.overall).toBe(100);
    expect(evaluation.quality).toBe("acceptable");
  });

  it("rejects malformed or incomplete responses", () => {
    expect(() => parseQaEvaluation("nope", "p", "m")).toThrow(AiResponseError);
    expect(() => parseQaEvaluation("{}", "p", "m")).toThrow(AiResponseError);
    expect(() =>
      parseQaEvaluation(JSON.stringify({ overall: 10, categories: [] }), "p", "m"),
    ).toThrow(AiResponseError);
  });

  it("tells the evaluator that alternatives are acceptable", () => {
    const { system, user } = buildQaPrompt(
      {
        cefrLevel: "A2",
        topic: "Work and education",
        question: "Was machst du beruflich?",
        reference: ["Ich arbeite als Ingenieur."],
      },
      "Ich bin Ingenieur.",
    );
    expect(system).toContain("must not be marked wrong for differing");
    expect(user).toContain("Was machst du beruflich?");
    expect(user).toContain("Ich arbeite als Ingenieur.");
    expect(user).toContain("Ich bin Ingenieur.");
    expect(QA_CATEGORIES).toHaveLength(7);
  });

  it("reports the provider status without leaking a key", async () => {
    const status = describeAiStatus();
    expect(status.configured).toBe(false);
    expect(JSON.stringify(status)).not.toMatch(/api[_-]?key/i);
    await expect(
      evaluateAnswer(
        { cefrLevel: "A1", topic: "x", question: "Wie heißt du?", reference: ["Anna"] },
        "Anna",
      ),
    ).rejects.toBeInstanceOf(AiUnavailableError);
  });

  it("records a failed evaluation while preserving the answer", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
    const session = startSession({ cefrLevel: "A1" })!;
    const stored = submitAnswer({
      sessionId: session.session.id,
      answer: "Ich heiße Anna.",
    });

    await recordEvaluation({
      attemptId: stored.attemptId,
      status: "failed",
      error: "No AI provider is configured.",
    });

    const rows = getDb().select().from(qaAttempts).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].answer).toBe("Ich heiße Anna.");
    expect(rows[0].status).toBe("failed");
    expect(rows[0].error).toContain("configured");
    expect(rows[0].score).toBeNull();
    expect(rows[0].evaluationJson).toBeNull();
  });

  it("records a successful evaluation with scores and feedback", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
    const session = startSession({ cefrLevel: "A1" })!;
    const stored = submitAnswer({ sessionId: session.session.id, answer: "Hallo!" });

    await recordEvaluation({
      attemptId: stored.attemptId,
      status: "evaluated",
      score: 75,
      evaluation: VALID_EVALUATION,
      grammar: VALID_EVALUATION.grammarLessons,
      lessons: VALID_EVALUATION.vocabulary,
    });

    const rows = getDb().select().from(qaAttempts).all();
    expect(rows[0].status).toBe("evaluated");
    expect(rows[0].score).toBe(75);
    expect(rows[0].evaluationJson).toBeTruthy();
    expect(rows[0].evaluatedAt).not.toBeNull();

    // Connected to the global progress + dashboard activity.
    const activities = getDb().all(
      sql`SELECT title FROM learning_activity`,
    ) as Array<{ title: string }>;
    expect(activities.some((row) => row.title.includes("German question"))).toBe(true);
  });

  it("reports statistics from real rows", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
    const empty = getQaStats();
    expect(empty.answers).toBe(0);
    expect(empty.averageScore).toBeNull();

    const session = startSession({ cefrLevel: "A1" })!;
    const stored = submitAnswer({ sessionId: session.session.id, answer: "Antwort" });
    await recordEvaluation({ attemptId: stored.attemptId, status: "evaluated", score: 60 });

    const stats = getQaStats();
    expect(stats.answers).toBe(1);
    expect(stats.evaluated).toBe(1);
    expect(stats.averageScore).toBe(60);
    expect(stats.sessions).toBe(1);
    expect(stats.topics.length).toBeGreaterThan(0);
  });
});

describe("Q&A API", () => {
  let testDb: TestDatabase;
  const savedKey = process.env.AI_API_KEY;

  beforeEach(async () => {
    testDb = createTestDatabase();
    delete process.env.AI_API_KEY;
    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
  });
  afterEach(() => {
    if (savedKey === undefined) delete process.env.AI_API_KEY;
    else process.env.AI_API_KEY = savedKey;
  });

  it("returns statistics and question categories", async () => {
    const response = await qaGet(
      new NextRequest(new Request("http://localhost/api/qa")),
    );
    const data = (await response.json()) as {
      stats: { answers: number };
      categories: string[];
      ai: { configured: boolean };
    };
    expect(data.stats.answers).toBe(0);
    expect(data.categories).toHaveLength(7);
    expect(data.ai.configured).toBe(false);
  });

  it("starts a session and accepts a written answer", async () => {
    const started = await qaPost(
      jsonRequest("http://localhost/api/qa", { action: "start", cefrLevel: "A1" }),
    );
    expect(started.status).toBe(201);
    const startData = (await started.json()) as {
      session: { id: string };
      question: { question: string };
    };
    expect(startData.question.question.trim().endsWith("?")).toBe(true);

    const answered = await qaPost(
      jsonRequest("http://localhost/api/qa", {
        action: "answer",
        sessionId: startData.session.id,
        answer: "Ich lerne Deutsch.",
      }),
    );
    // No provider is configured, so evaluation reports the failure honestly.
    expect(answered.status).toBe(503);
    const answerData = (await answered.json()) as {
      evaluation: unknown;
      error: string;
      session: { position: number };
    };
    expect(answerData.evaluation).toBeNull();
    expect(answerData.error).toMatch(/configured/i);
    expect(answerData.session.position).toBe(1);

    // The answer itself was preserved.
    const rows = getDb().select().from(qaAttempts).all();
    expect(rows[0].answer).toBe("Ich lerne Deutsch.");
    expect(rows[0].status).toBe("failed");
  });

  it("rejects malformed bodies", async () => {
    const response = await qaPost(
      jsonRequest("http://localhost/api/qa", { action: "answer", sessionId: "x" }),
    );
    expect(response.status).toBe(400);
  });
});

describe("Q&A migrations", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and keeps existing data", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(15);

    await importDictionary({ source: KAIKKI_DE, filePath: QUESTIONS });
    const before = Number(
      (getDb().all(sql`SELECT count(*) n FROM dictionary_entries`) as Array<{ n: number }>)[0].n,
    );
    expect(before).toBeGreaterThan(0);

    reopenDatabase(testDb.filePath);
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(
      Number(
        (getDb().all(sql`SELECT count(*) n FROM dictionary_entries`) as Array<{ n: number }>)[0].n,
      ),
    ).toBe(before);
  });

  it("creates the Q&A tables, indexes and columns", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining(["qa_sessions", "qa_attempts"]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    expect(indexes.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "idx_qa_sessions_status",
        "idx_qa_attempts_session",
        "idx_qa_attempts_status",
      ]),
    );

    const columns = getDb().all(sql`PRAGMA table_info(qa_attempts)`) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        "question",
        "answer",
        "evaluation_json",
        "score",
        "cefr_level",
        "repeated_mistake",
        "reference_json",
      ]),
    );
  });

  it("cascades attempts when a session is removed", async () => {
    const session = startSession({ cefrLevel: "A1" })!;
    submitAnswer({ sessionId: session.session.id, answer: "Hallo" });
    expect(getDb().select().from(qaAttempts).all()).toHaveLength(1);

    getDb().delete(qaSessions).where(sql`id = ${session.session.id}`).run();
    expect(getDb().select().from(qaAttempts).all()).toHaveLength(0);
  });
});
