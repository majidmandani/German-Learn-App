import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import { exerciseHistory, patternMastery } from "@/db/schema";
import {
  computePatternMastery,
  derivePatternExercises,
  evaluatePractice,
  explainAnswer,
  isDefinitive,
  matchesAccepted,
  normalizePractice,
  slotValueFrom,
  EXERCISE_DIFFICULTY,
  PATTERN_EXERCISE_TYPES,
} from "@/patterns/exercises";
import { importPatterns, parsePhrasebook, searchPatterns } from "@/patterns/import";
import { importCurriculum } from "@/grammar/import";
import {
  getPatternDetail,
  getPatternStats,
  listPatternCategories,
  listPatterns,
  submitPatternPractice,
} from "@/data/repositories/patternRepo";
import { NAV_ITEMS } from "@/app/(app)/navigation";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const FIXTURE = `
====Directions====
; How do I get to the station? : Wie komme ich zum Bahnhof? (''vee KOM-muh ikh tsoom BAHN-hohf?'')
; Turn left here, please. : Hier links abbiegen, bitte.
===Basics===
; What is your name? (informal) : Wie heißt du?
`;

const detailFor = (patternId: string) => {
  const detail = getPatternDetail(patternId);
  if (!detail) throw new Error("pattern detail missing");
  return detail;
};

describe("pattern navigation", () => {
  it("exposes Sentence Patterns in the application navigation", () => {
    const entry = NAV_ITEMS.find((item) => item.href === "/patterns");
    expect(entry).toBeDefined();
    expect(entry!.label).toBe("Sentence Patterns");
    expect(entry!.description.length).toBeGreaterThan(0);
    expect(entry!.icon).toBeDefined();
  });

  it("keeps every existing destination intact and unique", () => {
    const hrefs = NAV_ITEMS.map((item) => item.href);
    for (const href of [
      "/",
      "/dictionary",
      "/pronunciation",
      "/writing-listening",
      "/textbooks",
      "/grammar",
      "/settings",
      "/patterns",
    ]) {
      expect(hrefs).toContain(href);
    }
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

describe("exercise derivation and evaluation", () => {
  const pattern = {
    id: "p1",
    germanTemplate: "Wie komme ich zum _____ ?",
    purpose: "How do I get to the station?",
    examples: [
      {
        german: "Wie komme ich zum Bahnhof?",
        english: "How do I get to the station?",
        sourceRef: "pattern_examples:1",
      },
      {
        german: "Wie komme ich zum Flughafen?",
        english: "How do I get to the airport?",
        sourceRef: "pattern_examples:2",
      },
    ],
  };

  it("derives every derivable exercise type from source content", () => {
    const exercises = derivePatternExercises(pattern);
    const types = new Set(exercises.map((item) => item.exerciseType));
    expect(types).toContain("slot_fill");
    expect(types).toContain("sentence_build");
    expect(types).toContain("translate_en_de");
    expect(types).toContain("context_response");
    for (const type of types) expect(PATTERN_EXERCISE_TYPES).toContain(type);
  });

  it("orders exercises from guided to independent production", () => {
    const exercises = derivePatternExercises(pattern).sort(
      (a, b) => a.difficulty - b.difficulty,
    );
    expect(exercises[0].difficulty).toBe(EXERCISE_DIFFICULTY.slot_fill);
    expect(exercises[exercises.length - 1].difficulty).toBe(
      EXERCISE_DIFFICULTY.context_response,
    );
  });

  it("recovers a slot value from a template and its example", () => {
    const slot = slotValueFrom(pattern.germanTemplate, "Wie komme ich zum Bahnhof?");
    expect(slot).not.toBeNull();
    expect(slot!.value).toBe("Bahnhof");
    expect(slot!.prompt).toContain("_____");
  });

  it("refuses to derive a slot when template and example do not agree", () => {
    expect(slotValueFrom("Kein Platzhalter hier.", "Irgendein Satz.")).toBeNull();
    expect(slotValueFrom("Nur _____", "Nur")).toBeNull();
  });

  it("uses only source content as model answers", () => {
    for (const exercise of derivePatternExercises(pattern)) {
      expect(exercise.accepted.length).toBeGreaterThan(0);
      expect(exercise.sourceRef).toMatch(/^pattern_examples:/);
      if (exercise.exerciseType === "slot_fill") {
        // The slot value is a fragment taken from a source sentence.
        expect(
          pattern.examples.some((example) => example.german.includes(exercise.answer)),
        ).toBe(true);
      } else {
        expect(pattern.examples.map((example) => example.german)).toContain(exercise.answer);
      }
    }
  });

  it("normalises answers without destroying the stored text", () => {
    expect(normalizePractice("  Straße. ")).toBe("strasse");
    expect(normalizePractice("ÜBUNG")).toBe("uebung");
    expect(normalizePractice("Wie  geht's?")).toBe("wie geht's");
  });

  it("accepts any listed alternative answer", () => {
    expect(matchesAccepted(["Ich habe ein Haus.", "Ein Haus habe ich."], "ich habe ein haus")).toBe(
      true,
    );
    expect(matchesAccepted(["a"], "b")).toBe(false);
    expect(matchesAccepted(["a"], "   ")).toBe(false);
  });

  it("distinguishes word order from missing and extra words", () => {
    const ordered = explainAnswer("Ich gehe nach Hause.", "Hause ich gehe nach.");
    expect(ordered.kind).toBe("word_order");
    expect(ordered.evaluation).toBe("incorrect");

    const missing = explainAnswer("Ich gehe nach Hause.", "Ich gehe.");
    expect(missing.kind).toBe("missing_words");
    // Feedback lists normalised (lower-cased) tokens.
    expect(missing.missing).toContain("hause");

    const extra = explainAnswer("Ich gehe.", "Ich gehe schnell nach Hause.");
    expect(extra.kind).toBe("extra_words");

    const exact = explainAnswer("Ich gehe.", "Ich gehe.");
    expect(exact.kind).toBe("match");
    expect(exact.evaluation).toBe("correct");
  });

  it("never fails an open-ended exercise silently", () => {
    const exercise = derivePatternExercises(pattern).find(
      (item) => item.exerciseType === "translate_en_de",
    )!;
    expect(isDefinitive(exercise.exerciseType)).toBe(false);

    const wrong = evaluatePractice(exercise, "ein völlig anderer Satz");
    expect(wrong.evaluation).toBe("uncertain");
    expect(wrong.message.length).toBeGreaterThan(0);
  });

  it("judges guided exercises definitively", () => {
    const build = derivePatternExercises(pattern).find(
      (item) => item.exerciseType === "sentence_build",
    )!;
    expect(isDefinitive(build.exerciseType)).toBe(true);
    expect(evaluatePractice(build, build.answer).evaluation).toBe("correct");
    expect(evaluatePractice(build, "falsch hier komplett").evaluation).toBe("incorrect");
  });

  it("requires repeated successful practice for mastery", () => {
    expect(computePatternMastery({ attempts: 0, correct: 0, exercisesTotal: 4 })).toBe(
      "not_started",
    );
    expect(computePatternMastery({ attempts: 1, correct: 1, exercisesTotal: 4 })).toBe(
      "learning",
    );
    expect(computePatternMastery({ attempts: 6, correct: 3, exercisesTotal: 4 })).toBe("review");
    expect(computePatternMastery({ attempts: 6, correct: 5, exercisesTotal: 4 })).toBe(
      "mastered",
    );
    // High accuracy alone is not enough — attempts matter too.
    expect(computePatternMastery({ attempts: 2, correct: 2, exercisesTotal: 4 })).toBe(
      "learning",
    );
  });
});

describe("pattern practice repository", () => {
  let testDb: TestDatabase;
  let patternId: string;

  beforeEach(() => {
    testDb = createTestDatabase();
    importCurriculum();
    importPatterns(parsePhrasebook(FIXTURE));
    const patterns = listPatterns();
    expect(patterns.length).toBeGreaterThan(0);
    // Pick a pattern whose source sentences yield a full practice set
    // (including sentence building), so every flow below is exercised.
    const target = patterns.find((item) =>
      getPatternDetail(item.id)?.exercises.some(
        (exercise) => exercise.exerciseType === "sentence_build",
      ),
    );
    expect(target).toBeDefined();
    patternId = target!.id;
  });
  afterEach(() => testDb.cleanup());

  it("lists patterns with categories and progress", () => {
    const categories = listPatternCategories();
    expect(categories.length).toBeGreaterThan(0);
    for (const category of categories) {
      expect(category.patternCount).toBeGreaterThanOrEqual(0);
      expect(category.completedCount).toBeGreaterThanOrEqual(0);
    }

    const patterns = listPatterns();
    expect(patterns.every((item) => item.status === "not_started")).toBe(true);
    expect(patterns.every((item) => item.accuracy === 0)).toBe(true);
  });

  it("filters by category and CEFR level", () => {
    const first = listPatterns()[0];
    expect(listPatterns({ category: first.categorySlug }).every((item) => item.categorySlug === first.categorySlug)).toBe(true);
    expect(listPatterns({ cefr: first.cefrLevel ?? "A1" }).every((item) => item.cefrLevel === first.cefrLevel)).toBe(true);
    expect(listPatterns({ cefr: "C2" })).toHaveLength(0);
  });

  it("opens a pattern with content, examples and derived exercises", () => {
    const detail = detailFor(patternId);
    expect(detail.pattern.germanTemplate.length).toBeGreaterThan(0);
    expect(detail.pattern.verification).toBe("source_verified");
    expect(detail.pattern.audioAvailable).toBe(false);
    expect(detail.examples.length).toBeGreaterThan(0);
    expect(detail.examples[0].german.length).toBeGreaterThan(0);
    expect(detail.exercises.length).toBeGreaterThan(0);
    expect(detail.mastery).toBeNull();
  });

  it("returns null for a missing pattern", () => {
    expect(getPatternDetail("does-not-exist")).toBeNull();
  });

  it("links patterns to grammar lessons", () => {
    const detail = detailFor(patternId);
    expect(detail.grammarTopics.length).toBeGreaterThan(0);
    for (const topic of detail.grammarTopics) {
      expect(topic.slug.length).toBeGreaterThan(0);
      expect(topic.name.length).toBeGreaterThan(0);
    }
  });

  it("records an attempt and updates mastery immediately", () => {
    const detail = detailFor(patternId);
    const exercise = detail.exercises.find((item) => item.exerciseType === "sentence_build")!;

    const result = submitPatternPractice({
      patternId,
      exerciseId: exercise.id,
      answer: exercise.answer,
    });

    expect(result.evaluation).toBe("correct");
    expect(result.mastery.attempts).toBe(1);
    expect(result.mastery.correct).toBe(1);
    expect(result.mastery.accuracy).toBe(1);
    expect(result.mastery.status).toBe("learning");

    const row = getDb().select().from(patternMastery).all()[0];
    expect(row.patternId).toBe(patternId);
    expect(row.attempts).toBe(1);

    const log = getDb().select().from(exerciseHistory).all();
    expect(log).toHaveLength(1);
    expect(log[0].module).toBe("patterns");
    expect(log[0].patternId).toBe(patternId);
    expect(log[0].exerciseRef).toBe(exercise.id);
  });

  it("tracks incorrect answers and repeated mistakes", () => {
    const detail = detailFor(patternId);
    const exercise = detail.exercises.find((item) => item.exerciseType === "sentence_build")!;

    const first = submitPatternPractice({ patternId, exerciseId: exercise.id, answer: "anders" });
    expect(first.evaluation).not.toBe("correct");

    const second = submitPatternPractice({ patternId, exerciseId: exercise.id, answer: "wieder anders" });
    expect(second.repeatedMistake).toBe(true);
    expect(second.mastery.incorrect).toBe(2);
    expect(second.mastery.repeatedMistakes).toBe(1);
    expect(second.mastery.accuracy).toBe(0);
    expect(second.mastery.status).toBe("review");
  });

  it("reports module statistics from real attempts", () => {
    const empty = getPatternStats();
    expect(empty.patterns).toBeGreaterThan(0);
    expect(empty.attempts).toBe(0);
    expect(empty.accuracy).toBeNull();
    expect(empty.mastered).toBe(0);

    const detail = detailFor(patternId);
    const exercise = detail.exercises.find((item) => item.exerciseType === "sentence_build")!;
    submitPatternPractice({ patternId, exerciseId: exercise.id, answer: exercise.answer });

    const stats = getPatternStats();
    expect(stats.attempts).toBe(1);
    expect(stats.accuracy).toBe(1);
    expect(stats.practiced).toBe(1);
  });

  it("persists attempts and mastery across a restart", () => {
    const detail = detailFor(patternId);
    const exercise = detail.exercises.find((item) => item.exerciseType === "sentence_build")!;
    submitPatternPractice({ patternId, exerciseId: exercise.id, answer: exercise.answer });

    const before = getPatternStats();
    reopenDatabase(testDb.filePath);

    const after = getPatternStats();
    expect(after.attempts).toBe(before.attempts);
    expect(after.accuracy).toBe(before.accuracy);
    expect(after.practiced).toBe(before.practiced);
    expect(getPatternDetail(patternId)!.mastery!.attempts).toBe(1);
  });

  it("applies every migration and keeps existing data", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(11);

    const detail = detailFor(patternId);
    const exercise = detail.exercises[0];
    submitPatternPractice({ patternId, exerciseId: exercise.id, answer: exercise.answer });

    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(patternMastery).all()).toHaveLength(1);
    expect(getDb().select().from(exerciseHistory).all()).toHaveLength(1);
    expect(listPatterns().length).toBeGreaterThan(0);
  });

  it("creates the practice tables and indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toContain("pattern_mastery");

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const names = indexes.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(["idx_exercise_history_pattern", "idx_pattern_mastery_status"]),
    );

    const columns = getDb().all(
      sql`PRAGMA table_info(exercise_history)`,
    ) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining(["pattern_id", "exercise_ref"]),
    );
  });
});
