import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  dictionaryEntries,
  dictionarySources,
  dictionarySenses,
  dictionaryTranslations,
  dictationAttempts,
  exerciseHistory,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import { requireString } from "./shared";
import {
  PASS_ACCURACY,
  compareTranscription,
  feedbackFor,
  type TranscriptionComparison,
} from "@/dictation/compare";

/**
 * Audio dictation: exercise selection, the server-enforced two-playback limit
 * and transcription evaluation.
 *
 * Exercises are derived from dictionary entries that carry an **authentic
 * recording** (Wikimedia Commons, imported in Task 06). Nothing is synthesised
 * and no text-to-speech is substituted for a native recording.
 */

const MODULE = "writing-listening";
const ACTIVITY_TYPE = "dictation";
export const MAX_PLAYS = 2;

/** CEFR level → the difficulty band of exercises it should present. */
const LEVEL_DIFFICULTY: Record<string, [number, number]> = {
  A1: [1, 2],
  A2: [2, 3],
  B1: [3, 4],
  B2: [4, 5],
  C1: [5, 5],
  C2: [5, 5],
};

/** Difficulty derived from the length of the recorded phrase. */
export function difficultyForWordCount(count: number): number {
  if (count <= 1) return 1;
  if (count === 2) return 2;
  if (count <= 4) return 3;
  if (count <= 7) return 4;
  return 5;
}

const wordCountOf = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

export const exerciseRefFor = (entryId: string): string => `dict-${entryId}`;

export interface DictationExercise {
  id: string;
  entryId: string;
  cefrLevel: string;
  difficulty: number;
  referenceText: string;
  audioUrl: string | null;
  audioAttribution: string | null;
  wordCount: number;
  partOfSpeech: string | null;
  meanings: string[];
  sourceName: string | null;
  sourceLicense: string | null;
  sourceAttribution: string | null;
  playCount: number;
  canPlay: boolean;
  status: string | null;
}

interface CandidateRow {
  id: string;
  headword: string;
  audioUrl: string | null;
  audioAttribution: string | null;
  partOfSpeech: string | null;
  sourceId: string | null;
}

function buildExercise(
  row: CandidateRow,
  cefrLevel: string,
  playCount: number,
  status: string | null,
): DictationExercise {
  const db = getDb();
  const wordCount = wordCountOf(row.headword);

  const senseIds = db
    .select({ id: dictionarySenses.id })
    .from(dictionarySenses)
    .where(eq(dictionarySenses.entryId, row.id))
    .limit(5)
    .all()
    .map((sense) => sense.id);

  const meanings = senseIds.length
    ? db
        .select({ text: dictionaryTranslations.text })
        .from(dictionaryTranslations)
        .where(sql`sense_id IN (${sql.join(senseIds.map((id) => sql`${id}`), sql`, `)})`)
        .all()
        .map((item) => item.text)
    : [];

  const source = row.sourceId
    ? db
        .select()
        .from(dictionarySources)
        .where(eq(dictionarySources.id, row.sourceId))
        .limit(1)
        .all()[0]
    : undefined;

  return {
    id: exerciseRefFor(row.id),
    entryId: row.id,
    cefrLevel,
    difficulty: difficultyForWordCount(wordCount),
    referenceText: row.headword,
    audioUrl: row.audioUrl,
    audioAttribution: row.audioAttribution,
    wordCount,
    partOfSpeech: row.partOfSpeech,
    meanings: meanings.slice(0, 4),
    sourceName: source?.name ?? null,
    sourceLicense: source?.license ?? null,
    sourceAttribution: source?.attribution ?? null,
    playCount,
    canPlay: playCount < MAX_PLAYS,
    status,
  };
}

/**
 * Picks an authentic recording at the requested level. Exercises cycle through
 * the eligible pool so repeated starts do not always show the same word.
 */
export function pickExercise(cefrLevel: string): DictationExercise | null {
  if (!LEVEL_DIFFICULTY[cefrLevel]) {
    throw new ValidationError("cefrLevel must be one of A1, A2, B1, B2, C1, C2");
  }
  const [minDifficulty, maxDifficulty] = LEVEL_DIFFICULTY[cefrLevel];

  const rows = getDb()
    .select({
      id: dictionaryEntries.id,
      headword: dictionaryEntries.headword,
      audioUrl: dictionaryEntries.audioUrl,
      audioAttribution: dictionaryEntries.audioAttribution,
      partOfSpeech: dictionaryEntries.partOfSpeech,
      sourceId: dictionaryEntries.sourceId,
    })
    .from(dictionaryEntries)
    .where(isNotNull(dictionaryEntries.audioUrl))
    .orderBy(dictionaryEntries.headword)
    .limit(600)
    .all();

  const eligible = rows.filter((row) => {
    // Real speech: skip dictionary affixes/fragments such as "-ade" and
    // require at least one letter, so dictation material is a speakable term.
    if (!/^\p{L}/u.test(row.headword)) return false;
    const difficulty = difficultyForWordCount(wordCountOf(row.headword));
    return difficulty >= minDifficulty && difficulty <= maxDifficulty;
  });
  if (eligible.length === 0) return null;

  const attempts = getDb()
    .select({ n: sql<number>`count(*)` })
    .from(dictationAttempts)
    .all()[0].n;
  const offset = Number(attempts) % eligible.length;
  const row = eligible[offset];

  const attempt = getAttempt(exerciseRefFor(row.id));
  return buildExercise(
    row,
    cefrLevel,
    attempt?.playCount ?? 0,
    attempt?.status ?? null,
  );
}

export function getAttempt(exerciseRef: string) {
  const rows = getDb()
    .select()
    .from(dictationAttempts)
    .where(eq(dictationAttempts.exerciseRef, exerciseRef))
    .limit(1)
    .all();
  return rows[0] ?? null;
}

/**
 * Records one playback. The counter lives on the exercise row (unique
 * `exercise_ref`), so restarting the session or reloading the page does not
 * reset it — the limit is enforced here, not by hiding a button.
 */
export function registerPlay(cefrLevel: string, exerciseRef: string): {
  playCount: number;
  canPlay: boolean;
} {
  const normalized = requireString(exerciseRef, "exerciseRef", 160);
  if (!LEVEL_DIFFICULTY[cefrLevel]) {
    throw new ValidationError("cefrLevel must be one of A1, A2, B1, B2, C1, C2");
  }

  return withTransaction((db) => {
    const existing = db
      .select()
      .from(dictationAttempts)
      .where(eq(dictationAttempts.exerciseRef, normalized))
      .limit(1)
      .all();

    const timestamp = new Date();

    if (existing.length === 0) {
      const entryId = normalized.startsWith("dict-")
        ? normalized.slice("dict-".length)
        : normalized;
      db.insert(dictationAttempts)
        .values({
          id: `att-${normalized}-${Date.now()}`,
          exerciseRef: normalized,
          entryId,
          cefrLevel,
          difficulty: 1,
          playCount: 1,
          status: "in_progress",
          startedAt: timestamp,
          updatedAt: timestamp,
        })
        .run();
      // One play used, one still available.
      return { playCount: 1, canPlay: 1 < MAX_PLAYS };
    }

    const current = existing[0];
    if (current.playCount >= MAX_PLAYS) {
      return { playCount: current.playCount, canPlay: false };
    }

    const next = current.playCount + 1;
    db.update(dictationAttempts)
      .set({ playCount: next, updatedAt: timestamp })
      .where(eq(dictationAttempts.id, current.id))
      .run();

    // `canPlay` reports whether yet another playback is still permitted.
    return { playCount: next, canPlay: next < MAX_PLAYS };
  });
}

export interface DictationResult {
  comparison: TranscriptionComparison;
  feedback: { summary: string; tips: string[] };
  status: "evaluated" | "failed";
  attemptId: string;
}

/**
 * Stores the transcription and evaluates it against the reference.
 * Evaluation is local text comparison — no AI and no audio processing.
 */
export function submitTranscription(input: {
  cefrLevel: string;
  exerciseRef: string;
  submission: string;
}): DictationResult {
  const exerciseRef = requireString(input.exerciseRef, "exerciseRef", 160);
  const submission = requireString(input.submission, "submission", 5000);

  return withTransaction((db) => {
    const attempts = db
      .select()
      .from(dictationAttempts)
      .where(eq(dictationAttempts.exerciseRef, exerciseRef))
      .limit(1)
      .all();

    // The attempt row is created on first playback, but a submission must not
    // depend on it — create it here if the play call never reached the server.
    let attempt = attempts[0];
    if (!attempt) {
      const entryId = exerciseRef.startsWith("dict-")
        ? exerciseRef.slice("dict-".length)
        : exerciseRef;
      const timestamp = new Date();
      db.insert(dictationAttempts)
        .values({
          id: `att-${exerciseRef}-${Date.now()}`,
          exerciseRef,
          entryId,
          cefrLevel: input.cefrLevel,
          difficulty: 1,
          playCount: 0,
          status: "in_progress",
          startedAt: timestamp,
          updatedAt: timestamp,
        })
        .run();
      attempt = db
        .select()
        .from(dictationAttempts)
        .where(eq(dictationAttempts.exerciseRef, exerciseRef))
        .limit(1)
        .all()[0];
    }

    const entry = db
      .select({ headword: dictionaryEntries.headword })
      .from(dictionaryEntries)
      .where(eq(dictionaryEntries.id, attempt.entryId))
      .limit(1)
      .all();
    if (entry.length === 0) {
      throw new NotFoundError("dictionary entry", attempt.entryId);
    }

    const comparison = compareTranscription(entry[0].headword, submission);
    const feedback = feedbackFor(comparison);
    const timestamp = new Date();

    db.update(dictationAttempts)
      .set({
        status: "evaluated",
        submission,
        accuracy: comparison.overall,
        spellingAccuracy: comparison.spelling,
        punctuationAccuracy: comparison.punctuation,
        capitalizationAccuracy: comparison.capitalization,
        wordCount: wordCountOf(submission),
        differencesJson: JSON.stringify(comparison.differences),
        feedbackJson: JSON.stringify(feedback),
        correctedText: comparison.corrected,
        error: null,
        submittedAt: timestamp,
        updatedAt: timestamp,
      })
      .where(eq(dictationAttempts.id, attempt.id))
      .run();

    // Global exercise/mistake log. Accuracy is measured, the pass threshold is
    // the documented product rule (see compare.ts PASS_ACCURACY).
    const previous = db
      .select({ evaluation: exerciseHistory.evaluation })
      .from(exerciseHistory)
      .where(
        and(
          eq(exerciseHistory.module, MODULE),
          eq(exerciseHistory.exerciseRef, exerciseRef),
        ),
      )
      .all();
    const correct = comparison.overall >= PASS_ACCURACY;
    const repeatedMistake =
      !correct && previous.some((row) => row.evaluation === "incorrect");

    db.insert(exerciseHistory)
      .values({
        id: `dict-${exerciseRef}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        exerciseType: "dictation",
        module: MODULE,
        userAnswer: submission,
        expectedAnswer: entry[0].headword,
        evaluation: correct ? "correct" : "incorrect",
        score: comparison.overall,
        attemptAt: timestamp,
        createdAt: timestamp,
        exerciseRef,
        difficulty: attempt.difficulty,
        hintsUsed: 0,
        repeatedMistake,
      })
      .run();

    return { comparison, feedback, status: "evaluated", attemptId: attempt.id };
  });
}
