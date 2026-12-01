import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations, NotFoundError, ValidationError } from "@/db";
import { dictationAttempts, exerciseHistory } from "@/db/schema";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import {
  MAX_PLAYS,
  difficultyForWordCount,
  getAttempt,
  pickExercise,
  registerPlay,
  submitTranscription,
  exerciseRefFor,
} from "@/data/repositories/dictationRepo";
import {
  PASS_ACCURACY,
  compareTranscription,
  feedbackFor,
} from "@/dictation/compare";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
import path from "node:path";

describe("transcription comparison", () => {
  it("scores a perfect transcription at 100%", () => {
    const result = compareTranscription("Das Haus ist groß.", "Das Haus ist groß.");
    expect(result.overall).toBe(1);
    expect(result.spelling).toBe(1);
    expect(result.differences).toHaveLength(0);
    expect(result.corrected).toBe("Das Haus ist groß.");
  });

  it("accepts the Straße / Strasse spelling variant", () => {
    const result = compareTranscription("Die Straße ist groß.", "Die Strasse ist groß.");
    expect(result.spelling).toBe(1);
    expect(result.overall).toBe(1);
    expect(result.differences).toHaveLength(0);
  });

  it("detects a missing word", () => {
    const result = compareTranscription("Das Haus ist groß", "Das Haus ist");
    expect(result.missingWords).toContain("groß");
    expect(result.differences.some((item) => item.kind === "missing_word")).toBe(true);
    expect(result.overall).toBeLessThan(1);
  });

  it("detects an extra word", () => {
    const result = compareTranscription("Das Haus", "Das altes Haus hier");
    expect(result.extraWords.length).toBeGreaterThan(0);
    expect(result.differences.some((item) => item.kind === "extra_word")).toBe(true);
  });

  it("detects a wrong character", () => {
    const result = compareTranscription("Kuchen", "Kuchen".replace("c", "x"));
    expect(result.differences.some((item) => item.kind === "wrong_char")).toBe(true);
    expect(result.spelling).toBeLessThan(1);
  });

  it("detects an incorrect umlaut", () => {
    const result = compareTranscription("schön", "schon");
    expect(result.differences.some((item) => item.kind === "umlaut")).toBe(true);
    expect(result.spelling).toBeLessThan(1);
  });

  it("detects incorrect ß usage", () => {
    const result = compareTranscription("Straße", "Strasze");
    expect(result.differences.some((item) => item.kind === "sharp_s")).toBe(true);
  });

  it("detects capitalisation errors separately from spelling", () => {
    const result = compareTranscription("Das Haus", "das haus");
    expect(result.spelling).toBe(1);
    expect(result.capitalization).toBeLessThan(1);
    expect(result.differences.some((item) => item.kind === "case")).toBe(true);
  });

  it("keeps punctuation accuracy separate", () => {
    const result = compareTranscription("Ich gehe nach Hause.", "Ich gehe nach Hause");
    expect(result.spelling).toBe(1);
    expect(result.punctuation).toBeLessThan(1);
    expect(result.differences.some((item) => item.kind === "punctuation")).toBe(true);
  });

  it("scores an empty submission as zero without inventing differences", () => {
    const result = compareTranscription("Das Haus", "");
    expect(result.overall).toBe(0);
    expect(result.spelling).toBe(0);
    expect(result.missingWords).toEqual(["Das", "Haus"]);
    expect(result.differences).toHaveLength(1);
  });

  it("keeps spelling, capitalisation and punctuation as separate scores", () => {
    const result = compareTranscription("Das Haus ist groß.", "das haus ist gross");
    expect(result.spelling).toBeGreaterThanOrEqual(0);
    expect(result.spelling).toBeLessThanOrEqual(1);
    expect(result.capitalization).toBeLessThan(1);
    expect(result.punctuation).toBeLessThan(1);
    expect(result.overall).toBeLessThan(1);
    // Overall is dominated by spelling by design.
    expect(result.overall).toBeLessThanOrEqual(result.spelling);
  });

  it("produces actionable English feedback", () => {
    const withUmlaut = feedbackFor(compareTranscription("schön", "schon"));
    expect(withUmlaut.tips.join(" ")).toMatch(/umlaut/i);

    const perfect = feedbackFor(compareTranscription("Das Haus", "Das Haus"));
    expect(perfect.tips.join(" ")).toMatch(/No spelling problems/i);
    expect(PASS_ACCURACY).toBeGreaterThan(0);
    expect(PASS_ACCURACY).toBeLessThan(1);
  });
});

describe("exercise selection", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("derives difficulty from the length of the recording", () => {
    expect(difficultyForWordCount(1)).toBe(1);
    expect(difficultyForWordCount(2)).toBe(2);
    expect(difficultyForWordCount(4)).toBe(3);
    expect(difficultyForWordCount(7)).toBe(4);
    expect(difficultyForWordCount(20)).toBe(5);
  });

  it("only offers exercises that have an authentic recording", () => {
    const exercise = pickExercise("A1");
    expect(exercise).not.toBeNull();
    expect(exercise!.audioUrl).toBeTruthy();
    expect(exercise!.audioUrl).toMatch(/^https?:\/\//);
    expect(exercise!.referenceText.length).toBeGreaterThan(0);
    expect(exercise!.sourceName).toBeTruthy();
    expect(exercise!.sourceLicense).toContain("CC BY-SA");
  });

  it("keeps the exercise inside the level's difficulty band", () => {
    for (const level of ["A1", "A2", "B1", "B2", "C1", "C2"]) {
      const exercise = pickExercise(level);
      if (!exercise) continue;
      expect(exercise.cefrLevel).toBe(level);
      expect(exercise.difficulty).toBeGreaterThanOrEqual(1);
      expect(exercise.difficulty).toBeLessThanOrEqual(5);
    }
  });

  it("rejects an invalid CEFR level", () => {
    expect(() => pickExercise("Z9")).toThrow(ValidationError);
  });

  it("uses a stable exercise reference derived from the dictionary entry", () => {
    const exercise = pickExercise("A1")!;
    expect(exercise.id).toBe(exerciseRefFor(exercise.entryId));
  });
});

describe("two-playback limit", () => {
  let testDb: TestDatabase;
  let exerciseRef: string;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const exercise = pickExercise("A1")!;
    exerciseRef = exercise.id;
  });
  afterEach(() => testDb.cleanup());

  it("allows the first two plays and refuses the third", () => {
    const first = registerPlay("A1", exerciseRef);
    expect(first.playCount).toBe(1);
    expect(first.canPlay).toBe(true);

    const second = registerPlay("A1", exerciseRef);
    expect(second.playCount).toBe(2);
    expect(second.canPlay).toBe(false);

    // Server-side enforcement: the count does not keep growing.
    const third = registerPlay("A1", exerciseRef);
    expect(third.playCount).toBe(MAX_PLAYS);
    expect(third.canPlay).toBe(false);
    expect(getAttempt(exerciseRef)!.playCount).toBe(MAX_PLAYS);
  });

  it("cannot be reset by starting the exercise again", () => {
    registerPlay("A1", exerciseRef);
    registerPlay("A1", exerciseRef);

    // A fresh "load exercise" call goes through the same persisted row.
    const exercise = pickExercise("A1")!;
    if (exercise.id === exerciseRef) {
      expect(exercise.playCount).toBe(MAX_PLAYS);
      expect(exercise.canPlay).toBe(false);
    }
    expect(getAttempt(exerciseRef)!.playCount).toBe(MAX_PLAYS);
  });

  it("preserves the replay counter across a restart", () => {
    registerPlay("A1", exerciseRef);
    registerPlay("A1", exerciseRef);
    reopenDatabase(testDb.filePath);

    expect(getAttempt(exerciseRef)!.playCount).toBe(MAX_PLAYS);
    expect(registerPlay("A1", exerciseRef)).toEqual({
      playCount: MAX_PLAYS,
      canPlay: false,
    });
  });
});

describe("transcription submission", () => {
  let testDb: TestDatabase;
  let exerciseRef: string;
  let reference: string;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const exercise = pickExercise("A1")!;
    exerciseRef = exercise.id;
    reference = exercise.referenceText;
  });
  afterEach(() => testDb.cleanup());

  it("stores scores, differences and feedback", () => {
    const result = submitTranscription({
      cefrLevel: "A1",
      exerciseRef,
      submission: reference.toUpperCase(),
    });

    expect(result.status).toBe("evaluated");
    expect(result.comparison.overall).toBeGreaterThan(0);
    expect(result.feedback.summary.length).toBeGreaterThan(0);

    const row = getAttempt(exerciseRef)!;
    expect(row.status).toBe("evaluated");
    expect(row.submission).toBe(reference.toUpperCase());
    expect(row.accuracy).toBeCloseTo(result.comparison.overall, 5);
    expect(row.spellingAccuracy).not.toBeNull();
    expect(row.punctuationAccuracy).not.toBeNull();
    expect(row.capitalizationAccuracy).not.toBeNull();
    expect(JSON.parse(row.differencesJson as string)).toBeInstanceOf(Array);
    expect(row.error).toBeNull();
  });

  it("records the attempt in the global exercise log", () => {
    submitTranscription({ cefrLevel: "A1", exerciseRef, submission: reference });

    const rows = getDb().select().from(exerciseHistory).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].module).toBe("writing-listening");
    expect(rows[0].exerciseType).toBe("dictation");
    expect(rows[0].exerciseRef).toBe(exerciseRef);
    expect(rows[0].expectedAnswer).toBe(reference);
    expect(["correct", "incorrect"]).toContain(rows[0].evaluation);
    expect(rows[0].repeatedMistake).toBe(false);
  });

  it("flags a repeated mistake on a second failed attempt", () => {
    submitTranscription({ cefrLevel: "A1", exerciseRef, submission: "falsch hier" });
    submitTranscription({ cefrLevel: "A1", exerciseRef, submission: "wieder falsch" });

    const rows = getDb().select().from(exerciseHistory).all();
    expect(rows).toHaveLength(2);
    expect(rows.some((row) => row.repeatedMistake)).toBe(true);
    expect(rows.every((row) => row.evaluation === "incorrect")).toBe(true);
  });

  it("preserves an evaluation across a restart", () => {
    submitTranscription({ cefrLevel: "A1", exerciseRef, submission: reference });
    reopenDatabase(testDb.filePath);

    const row = getAttempt(exerciseRef)!;
    expect(row.status).toBe("evaluated");
    expect(row.accuracy).toBeGreaterThan(0);
    expect(getDb().select().from(exerciseHistory).all()).toHaveLength(1);
  });

  it("rejects an unknown exercise and an empty transcription", () => {
    expect(() =>
      submitTranscription({ cefrLevel: "A1", exerciseRef: "dict-missing", submission: "x" }),
    ).toThrow(NotFoundError);
    expect(() =>
      submitTranscription({ cefrLevel: "A1", exerciseRef, submission: "   " }),
    ).toThrow(ValidationError);
  });
});

describe("dictation migrations", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and keeps existing data", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(14);

    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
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

  it("creates the dictation table with its unique replay constraint", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toContain("dictation_attempts");

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    expect(indexes.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "idx_dictation_attempts_status",
        "idx_dictation_attempts_started",
        "idx_dictation_attempts_entry",
      ]),
    );

    const columns = getDb().all(
      sql`PRAGMA table_info(dictation_attempts)`,
    ) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        "exercise_ref",
        "play_count",
        "accuracy",
        "spelling_accuracy",
        "differences_json",
        "status",
      ]),
    );
  });

  it("rejects a duplicate exercise reference", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const exercise = pickExercise("A1")!;
    registerPlay("A1", exercise.id);

    expect(() =>
      getDb()
        .insert(dictationAttempts)
        .values({
          id: "dup",
          exerciseRef: exercise.id,
          entryId: exercise.entryId,
          cefrLevel: "A1",
          startedAt: new Date(),
          updatedAt: new Date(),
        })
        .run(),
    ).toThrow();
  });
});
