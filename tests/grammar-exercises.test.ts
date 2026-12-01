import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import { exerciseHistory, grammarExercises, grammarMastery } from "@/db/schema";
import { CURRICULUM, flattenCurriculum } from "@/grammar/curriculum";
import { importCurriculum, importExamples } from "@/grammar/import";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import {
  EXERCISE_TYPES,
  MASTERY_RULES,
  computeMastery,
  evaluateAnswer,
  evaluateTyped,
  isDefinitiveType,
  normalizeAnswer,
  requiresSelfAssessment,
} from "@/grammar/exercises";
import { deriveExercisesFromExample } from "@/grammar/seedExercises";
import {
  getGrammarStats,
  getMastery,
  listExercises,
  seedExercisesFromExamples,
  submitAnswer,
} from "@/data/repositories/grammarExerciseRepo";
import { getLesson, listLevels, setTopicProgress } from "@/data/repositories/grammarRepo";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
const SEEDS = path.join(process.cwd(), "tests/fixtures/kaikki-grammar-seeds.jsonl");

async function seedCurriculumWithExercises(): Promise<string> {
  importCurriculum();
  await importDictionary({ source: KAIKKI_DE, filePath: SEEDS });
  await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  importExamples(4);
  const result = seedExercisesFromExamples();
  expect(result.inserted).toBeGreaterThan(0);
  // The fixture's sourced examples all belong to `sein-und-haben`.
  return "sein-und-haben";
}

describe("answer evaluation", () => {
  it("normalises case, whitespace and edge punctuation", () => {
    expect(normalizeAnswer("  Das   Haus. ")).toBe(normalizeAnswer("das haus"));
    expect(normalizeAnswer("Haus,")).toBe("haus");
  });

  it("accepts German spelling variants without changing the source", () => {
    expect(normalizeAnswer("Straße")).toBe(normalizeAnswer("strasse"));
    expect(normalizeAnswer("Übung")).toBe(normalizeAnswer("Uebung"));
    expect(normalizeAnswer("schön")).toBe(normalizeAnswer("schoen"));
    // …but never conflates different words.
    expect(normalizeAnswer("schön")).not.toBe(normalizeAnswer("schonen"));
  });

  it("matches any accepted alternative", () => {
    const key = { accepted: ["the house", "a house"] };
    expect(evaluateAnswer(key, "A House!").evaluation).toBe("correct");
    expect(evaluateAnswer(key, "an apartment").evaluation).toBe("uncertain");
  });

  it("returns uncertain for an empty answer", () => {
    expect(evaluateAnswer({ accepted: ["haus"] }, "   ").evaluation).toBe("uncertain");
  });

  it("treats definitive types as right-or-wrong and open types as uncertain", () => {
    expect(isDefinitiveType("multiple_choice")).toBe(true);
    expect(isDefinitiveType("sentence_order")).toBe(true);
    expect(requiresSelfAssessment("short_answer")).toBe(true);

    expect(evaluateTyped("multiple_choice", { accepted: ["a"] }, "b").evaluation).toBe(
      "incorrect",
    );
    expect(evaluateTyped("short_answer", { accepted: ["a"] }, "b").evaluation).toBe(
      "uncertain",
    );
    expect(evaluateTyped("fill_blank", { accepted: ["Haus"] }, "haus").evaluation).toBe(
      "correct",
    );
  });

  it("covers every declared exercise type", () => {
    expect(EXERCISE_TYPES).toHaveLength(8);
    for (const type of EXERCISE_TYPES) {
      expect(typeof isDefinitiveType(type)).toBe("boolean");
      expect(typeof requiresSelfAssessment(type)).toBe("boolean");
    }
  });
});

describe("mastery calculation", () => {
  it("reports not_started with no attempts", () => {
    expect(
      computeMastery({
        exercisesTotal: 6,
        attempts: 0,
        correct: 0,
        incorrect: 0,
        exercisesAttempted: 0,
        exercisesCorrect: 0,
      }),
    ).toBe("not_started");
  });

  it("reports learning after a single attempt", () => {
    expect(
      computeMastery({
        exercisesTotal: 6,
        attempts: 1,
        correct: 1,
        incorrect: 0,
        exercisesAttempted: 1,
        exercisesCorrect: 1,
      }),
    ).toBe("learning");
  });

  it("reports review when accuracy drops below the threshold", () => {
    expect(
      computeMastery({
        exercisesTotal: 6,
        attempts: 5,
        correct: 2,
        incorrect: 3,
        exercisesAttempted: 5,
        exercisesCorrect: 2,
      }),
    ).toBe("review");
  });

  it("reports mastered only after repeated successful performance", () => {
    expect(
      computeMastery({
        exercisesTotal: 24,
        attempts: 6,
        correct: 5,
        incorrect: 1,
        exercisesAttempted: 16,
        exercisesCorrect: 15,
      }),
    ).toBe("mastered");

    // High accuracy alone is not enough — exercise coverage matters too.
    expect(
      computeMastery({
        exercisesTotal: 24,
        attempts: 3,
        correct: 3,
        incorrect: 0,
        exercisesAttempted: 3,
        exercisesCorrect: 3,
      }),
    ).toBe("learning");
  });

  it("remains attainable for a topic with very few exercises", () => {
    expect(
      computeMastery({
        exercisesTotal: 2,
        attempts: 4,
        correct: 4,
        incorrect: 0,
        exercisesAttempted: 2,
        exercisesCorrect: 2,
      }),
    ).toBe("mastered");
  });

  it("publishes its thresholds", () => {
    expect(MASTERY_RULES.masteredAccuracy).toBeGreaterThanOrEqual(0.8);
    expect(MASTERY_RULES.masteredMinAttempts).toBeGreaterThanOrEqual(3);
  });
});

describe("exercise derivation from licensed examples", () => {
  it("derives the derivable types and never an unsourceable one", () => {
    const derived = deriveExercisesFromExample(
      {
        german: "Die Kinder spielen draußen.",
        english: "The children are playing outside.",
        sourceRef: "grammar_examples:test",
        distractors: ["I have a house.", "We are going home."],
      },
      0,
    );

    const types = derived.map((item) => item.exerciseType);
    expect(types).toContain("translate_de_en");
    expect(types).toContain("translate_en_de");
    expect(types).toContain("fill_blank");
    expect(types).toContain("sentence_order");
    expect(types).toContain("multiple_choice");
    expect(types).toContain("short_answer");
    // No licensed incorrect/transformed pair exists, so neither is invented.
    expect(types).not.toContain("error_correction");
    expect(types).not.toContain("sentence_transformation");

    for (const exercise of derived) {
      expect(exercise.answerKey.accepted.length).toBeGreaterThan(0);
      expect(exercise.instruction.length).toBeGreaterThan(0);
      expect(exercise.sourceRef).toBe("grammar_examples:test");
      expect(exercise.hints.length).toBeGreaterThan(0);
    }
  });

  it("uses only real sentences as multiple-choice options", () => {
    const derived = deriveExercisesFromExample(
      {
        german: "Ich habe ein Haus.",
        english: "I have a house.",
        sourceRef: "grammar_examples:test",
        distractors: ["She is reading a book.", "I have a house."],
      },
      1,
    );
    const mc = derived.find((item) => item.exerciseType === "multiple_choice")!;
    expect(mc.options).toContain("I have a house.");
    expect(mc.options).not.toContain("I have a house.".concat("!!!"));
    expect(mc.options!.every((option) => option.length > 0)).toBe(true);
    expect(new Set(mc.options).size).toBe(mc.options!.length);
  });

  it("produces no exercises without an English translation", () => {
    const derived = deriveExercisesFromExample(
      { german: "Satz ohne Übersetzung.", english: null, sourceRef: "x" },
      0,
    );
    expect(derived).toHaveLength(0);
  });

  it("is deterministic", () => {
    const source = {
      german: "Das ist ein Test.",
      english: "This is a test.",
      sourceRef: "grammar_examples:test",
      distractors: ["Something else entirely.", "Another sentence here."],
    };
    const first = deriveExercisesFromExample(source, 3);
    const second = deriveExercisesFromExample(source, 3);
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
  });
});

describe("exercise import and delivery", () => {
  let testDb: TestDatabase;
  let topicId: string;

  beforeEach(async () => {
    testDb = createTestDatabase();
    topicId = await seedCurriculumWithExercises();
  });
  afterEach(() => testDb.cleanup());

  it("creates exercises with a verified answer key and source", () => {
    const exercises = listExercises(topicId);
    expect(exercises.length).toBeGreaterThan(0);
    expect(exercises[0].total).toBe(exercises.length);
    expect(exercises[0].position).toBe(1);
    for (const exercise of exercises) {
      expect(exercise.instruction.length).toBeGreaterThan(0);
      expect(exercise.prompt.length).toBeGreaterThan(0);
      expect(["de", "en"]).toContain(exercise.promptLanguage);
      expect(exercise.sourceAttribution).toContain("Wiktionary");
    }
  });

  it("is idempotent", () => {
    const first = listExercises(topicId).length;
    const again = seedExercisesFromExamples();
    expect(again.inserted).toBe(0);
    expect(again.skipped).toBeGreaterThan(0);
    expect(listExercises(topicId)).toHaveLength(first);
  });

  it("returns an empty list for a topic with no sourced content", () => {
    expect(listExercises("imperative")).toHaveLength(0);
  });

  it("reports how many topics have no exercises", () => {
    const result = seedExercisesFromExamples();
    expect(result.topicsWithoutExercises).toBe(
      flattenCurriculum().length - result.topicsCovered,
    );
  });
});

describe("submitting answers", () => {
  let testDb: TestDatabase;
  let topicId: string;
  let exercises: ReturnType<typeof listExercises>;

  beforeEach(async () => {
    testDb = createTestDatabase();
    topicId = await seedCurriculumWithExercises();
    exercises = listExercises(topicId);
  });
  afterEach(() => testDb.cleanup());

  const find = (type: string) => {
    const exercise = exercises.find((item) => item.exerciseType === type);
    if (!exercise) throw new Error(`missing exercise type ${type}`);
    return exercise;
  };

  /** Reads the stored answer key straight from the database. */
  const keyOf = (exerciseId: string): string[] => {
    const row = getDb()
      .select()
      .from(grammarExercises)
      .where(sql`id = ${exerciseId}`)
      .all()[0];
    return JSON.parse(row.answerKeyJson as string) as string[];
  };

  it("records a correct definitive answer", () => {
    const exercise = find("sentence_order");
    const key = keyOf(exercise.id);
    // The prompt is deliberately shuffled; the key holds the source order.
    expect(exercise.prompt.split(" | ").join(" ")).not.toBe(key[0]);

    const outcome = submitAnswer({ exerciseId: exercise.id, answer: key[0] });
    expect(outcome.needsSelfAssessment).toBe(false);
    expect(outcome.result!.evaluation).toBe("correct");
    expect(outcome.result!.explanation).toBeTruthy();
    expect(outcome.mastery.attempts).toBe(1);
    expect(outcome.mastery.correct).toBe(1);
  });

  it("accepts the reordered sentence in any spacing", () => {
    const exercise = find("sentence_order");
    const key = keyOf(exercise.id);
    const spaced = key[0].split(" ").join("   ");
    const outcome = submitAnswer({ exerciseId: exercise.id, answer: spaced });
    expect(outcome.result!.evaluation).toBe("correct");
  });

  it("marks a wrong definitive answer incorrect", () => {
    const exercise = find("multiple_choice");
    const key = keyOf(exercise.id);
    const wrongOption = (exercise.options ?? []).find((option) => !key.includes(option));
    expect(wrongOption).toBeDefined();

    const outcome = submitAnswer({ exerciseId: exercise.id, answer: wrongOption! });
    expect(outcome.result!.evaluation).toBe("incorrect");
    expect(outcome.mastery.incorrect).toBe(1);
    expect(outcome.mastery.accuracy).toBe(0);
  });

  it("never auto-judges an open-ended answer", () => {
    const exercise = find("short_answer");
    const outcome = submitAnswer({ exerciseId: exercise.id, answer: "something else" });

    expect(outcome.needsSelfAssessment).toBe(true);
    expect(outcome.result).toBeNull();
    // Nothing was recorded.
    expect(getDb().select().from(exerciseHistory).all()).toHaveLength(0);
    expect(outcome.mastery.attempts).toBe(0);
  });

  it("accepts the learner's self-assessment on the second call", () => {
    const exercise = find("translate_de_en");
    const first = submitAnswer({ exerciseId: exercise.id, answer: "totally wrong" });
    expect(first.needsSelfAssessment).toBe(true);

    const confirmed = submitAnswer({
      exerciseId: exercise.id,
      answer: "totally wrong",
      selfAssessment: true,
    });
    expect(confirmed.needsSelfAssessment).toBe(false);
    expect(confirmed.result!.evaluation).toBe("self_correct");
    expect(confirmed.mastery.correct).toBe(1);

    const rejected = submitAnswer({
      exerciseId: find("translate_en_de").id,
      answer: "nope",
      selfAssessment: false,
    });
    expect(rejected.result!.evaluation).toBe("self_incorrect");
    expect(rejected.mastery.incorrect).toBe(1);
  });

  it("accepts a normalised answer for an open type without self-assessment", () => {
    const exercise = find("fill_blank");
    const key = keyOf(exercise.id);
    const outcome = submitAnswer({
      exerciseId: exercise.id,
      answer: key[0].toUpperCase(),
    });
    expect(outcome.result!.evaluation).toBe("correct");
    expect(outcome.needsSelfAssessment).toBe(false);
  });

  it("tracks hints used and repeated mistakes", () => {
    const exercise = find("multiple_choice");
    const key = keyOf(exercise.id);
    const wrong = (exercise.options ?? []).find((option) => !key.includes(option))!;

    submitAnswer({ exerciseId: exercise.id, answer: wrong, hintsUsed: 2 });
    const second = submitAnswer({ exerciseId: exercise.id, answer: wrong, hintsUsed: 1 });

    expect(second.result!.repeatedMistake).toBe(true);
    expect(second.mastery.hintsUsed).toBe(3);
    expect(second.mastery.incorrect).toBe(2);
  });

  it("rejects an unknown exercise", () => {
    expect(() => submitAnswer({ exerciseId: "missing", answer: "x" })).toThrow();
  });

  it("persists attempts and mastery across a restart", () => {
    const exercise = find("sentence_order");
    submitAnswer({
      exerciseId: exercise.id,
      answer: exercise.prompt.split(" | ").join(" "),
    });

    const before = getMastery(topicId)!;
    reopenDatabase(testDb.filePath);

    const after = getMastery(topicId)!;
    expect(after.attempts).toBe(before.attempts);
    expect(after.correct).toBe(before.correct);
    expect(after.status).toBe(before.status);
    expect(getDb().select().from(exerciseHistory).all()).toHaveLength(1);
  });

  it("moves topic progress to in_progress after an attempt", async () => {
    const exercise = find("multiple_choice");
    const key = keyOf(exercise.id);
    const right = (exercise.options ?? []).find((option) => key.includes(option))!;
    submitAnswer({ exerciseId: exercise.id, answer: right });

    const lesson = getLesson(topicId)!;
    expect(["in_progress", "completed"]).toContain(lesson.topic.progress);
  });

  it("does not complete topic progress from opening alone", () => {
    getLesson(topicId);
    const level = listLevels().find((item) => item.code === CURRICULUM[0].code)!;
    expect(level.completedCount).toBe(0);
  });
});

describe("grammar statistics and migration safety", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await seedCurriculumWithExercises();
  });
  afterEach(() => testDb.cleanup());

  it("reports real statistics", () => {
    const empty = getGrammarStats();
    expect(empty.exercisesCompleted).toBe(0);
    expect(empty.accuracy).toBeNull();
    expect(empty.totalTopics).toBe(flattenCurriculum().length);
    expect(empty.topicsNotStarted).toBe(empty.totalTopics);

    const exercise = listExercises("sein-und-haben").find(
      (item) => item.exerciseType === "multiple_choice",
    )!;
    const key = JSON.parse(
      getDb()
        .select()
        .from(grammarExercises)
        .where(sql`id = ${exercise.id}`)
        .all()[0].answerKeyJson as string,
    ) as string[];
    submitAnswer({ exerciseId: exercise.id, answer: key[0] });

    const stats = getGrammarStats();
    expect(stats.exercisesCompleted).toBe(1);
    expect(stats.accuracy).toBe(1);
    expect(stats.topicsNotStarted).toBe(empty.totalTopics - 1);
    expect(stats.topicsInProgress).toBe(1);
  });

  it("applies every migration and keeps existing data", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(9);

    const before = getDb().select().from(grammarExercises).all().length;
    expect(before).toBeGreaterThan(0);

    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(grammarExercises).all()).toHaveLength(before);
    expect(getDb().select().from(grammarMastery).all().length).toBeGreaterThanOrEqual(0);
  });

  it("creates the exercise and mastery tables with indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining(["grammar_exercises", "grammar_mastery"]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const names = indexes.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "idx_grammar_exercises_topic",
        "idx_exercise_history_topic",
      ]),
    );
  });

  it("extends exercise_history with the grammar columns", () => {
    const columns = getDb().all(
      sql`PRAGMA table_info(exercise_history)`,
    ) as Array<{ name: string }>;
    const names = columns.map((column) => column.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "exercise_id",
        "topic_id",
        "hints_used",
        "difficulty",
        "repeated_mistake",
      ]),
    );
  });
});
