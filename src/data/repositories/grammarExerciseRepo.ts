import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  exerciseHistory,
  grammarExamples,
  grammarExercises,
  grammarMastery,
  grammarTopics,
  learningProgress,
} from "@/db/schema";
import { deriveExercisesFromExample } from "@/grammar/seedExercises";
import { NotFoundError, ValidationError } from "@/db/errors";
import { requireString } from "./shared";
import { progressRepo } from "./progressRepo";
import type { GrammarStats } from "@/grammar/grammarTypes";
import {
  computeMastery,
  evaluateTyped,
  requiresSelfAssessment,
  type AttemptResult,
  type ExerciseType,
  type ExerciseView,
  type StoredEvaluation,
  type TopicMastery,
} from "@/grammar/exercises";

/**
 * Grammar exercise delivery, evaluation and mastery.
 *
 * Content comes from `grammar_exercises`; judging lives in `@/grammar/exercises`.
 * This repository only stores attempts and derives mastery from them — the
 * mastery counters and `grammar_mastery` row are recomputed inside the same
 * transaction as the attempt, so they can never drift.
 */

const MODULE = "grammar";
const ACTIVITY = "topic";

const parseArray = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

/** Exercises for a topic in teaching order, with position metadata. */
export function listExercises(topicId: string): ExerciseView[] {
  const normalized = requireString(topicId, "topicId", 120);
  const rows = getDb()
    .select({
      exercise: grammarExercises,
      attribution: sql<string | null>`(
        SELECT s.attribution FROM grammar_sources s WHERE s.id = grammar_exercises.source_id
      )`,
    })
    .from(grammarExercises)
    .where(eq(grammarExercises.topicId, normalized))
    .orderBy(asc(grammarExercises.sortOrder))
    .all();

  return rows.map((row, index) => {
    const exercise = row.exercise;
    return {
      id: exercise.id,
      topicId: exercise.topicId,
      exerciseType: exercise.exerciseType as ExerciseType,
      difficulty: exercise.difficulty,
      instruction: exercise.instruction,
      context: exercise.context,
      prompt: exercise.prompt,
      promptLanguage: exercise.promptLanguage,
      options: parseArray(exercise.optionsJson).length
        ? parseArray(exercise.optionsJson)
        : null,
      explanation: exercise.explanation,
      hints: parseArray(exercise.hintsJson),
      sourceAttribution: row.attribution,
      position: index + 1,
      total: rows.length,
    };
  });
}

export function getMastery(topicId: string): TopicMastery | null {
  const rows = getDb()
    .select()
    .from(grammarMastery)
    .where(eq(grammarMastery.topicId, topicId))
    .limit(1)
    .all();
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    topicId: row.topicId,
    exercisesTotal: row.exercisesTotal,
    exercisesAttempted: row.exercisesAttempted,
    exercisesCorrect: row.exercisesCorrect,
    attempts: row.attempts,
    correct: row.correct,
    incorrect: row.incorrect,
    hintsUsed: row.hintsUsed,
    accuracy: row.accuracy,
    status: row.status as TopicMastery["status"],
    masteredAt: row.masteredAt ? row.masteredAt.toISOString() : null,
  };
}

export interface SubmitAnswerInput {
  exerciseId: string;
  answer: string;
  hintsUsed?: number;
  durationMs?: number | null;
  /** Provided on the second step for open-ended exercises. */
  selfAssessment?: boolean;
}

export interface SubmitAnswerResult {
  /** True when the answer could not be judged and the learner must decide. */
  needsSelfAssessment: boolean;
  result: AttemptResult | null;
  mastery: TopicMastery;
  /** True when this attempt moved the topic to mastered. */
  newlyMastered: boolean;
}

function rebuildMastery(topicId: string, exercisesTotal: number) {
  const db = getDb();
  const attempts = db
    .select()
    .from(exerciseHistory)
    .where(eq(exerciseHistory.topicId, topicId))
    .all();

  const correct = attempts.filter(
    (row) => row.evaluation === "correct" || row.evaluation === "self_correct",
  ).length;
  const incorrect = attempts.length - correct;
  const hintsUsed = attempts.reduce((sum, row) => sum + (row.hintsUsed ?? 0), 0);

  const attemptedExercises = new Set(
    attempts.map((row) => row.exerciseId).filter((id): id is string => !!id),
  );
  const correctExercises = new Set(
    attempts
      .filter((row) => row.evaluation === "correct" || row.evaluation === "self_correct")
      .map((row) => row.exerciseId)
      .filter((id): id is string => !!id),
  );

  const accuracy = attempts.length > 0 ? correct / attempts.length : 0;
  const status = computeMastery({
    exercisesTotal,
    attempts: attempts.length,
    correct,
    incorrect,
    exercisesAttempted: attemptedExercises.size,
    exercisesCorrect: correctExercises.size,
  });

  const timestamp = new Date();
  const existing = db
    .select()
    .from(grammarMastery)
    .where(eq(grammarMastery.topicId, topicId))
    .limit(1)
    .all();

  const values = {
    topicId,
    exercisesTotal,
    exercisesAttempted: attemptedExercises.size,
    exercisesCorrect: correctExercises.size,
    attempts: attempts.length,
    correct,
    incorrect,
    hintsUsed,
    accuracy,
    status,
    masteredAt: status === "mastered" ? (existing[0]?.masteredAt ?? timestamp) : null,
    updatedAt: timestamp,
  };

  if (existing.length === 0) db.insert(grammarMastery).values(values).run();
  else
    db.update(grammarMastery)
      .set(values)
      .where(eq(grammarMastery.topicId, topicId))
      .run();

  return values as unknown as TopicMastery;
}

/**
 * Records one answer.
 *
 * Open-ended types return `needsSelfAssessment` **without writing anything**
 * the first time, so an uncertain answer is never silently counted as correct
 * (or as incorrect). The second call carries the learner's decision.
 */
export function submitAnswer(input: SubmitAnswerInput): SubmitAnswerResult {
  const exerciseId = requireString(input.exerciseId, "exerciseId", 64);
  const answer = typeof input.answer === "string" ? input.answer : "";
  const hintsUsed = Math.max(0, Math.min(9, Math.trunc(input.hintsUsed ?? 0)));

  const exerciseRows = getDb()
    .select()
    .from(grammarExercises)
    .where(eq(grammarExercises.id, exerciseId))
    .limit(1)
    .all();
  if (exerciseRows.length === 0) throw new NotFoundError("exercise", exerciseId);
  const exercise = exerciseRows[0];

  const type = exercise.exerciseType as ExerciseType;
  let accepted: string[] = [];
  try {
    const parsed: unknown = JSON.parse(exercise.answerKeyJson);
    if (Array.isArray(parsed)) accepted = parsed.filter((v): v is string => typeof v === "string");
  } catch {
    accepted = [];
  }
  if (accepted.length === 0) {
    throw new ValidationError("this exercise has no verified answer key");
  }

  const first = evaluateTyped(type, { accepted }, answer);

  if (first.evaluation === "uncertain" && input.selfAssessment === undefined) {
    if (requiresSelfAssessment(type)) {
      return {
        needsSelfAssessment: true,
        result: null,
        mastery: getMastery(exercise.topicId) ?? emptyMastery(exercise.topicId),
        newlyMastered: false,
      };
    }
  }

  const evaluation: StoredEvaluation =
    input.selfAssessment === undefined
      ? first.evaluation
      : input.selfAssessment
        ? "self_correct"
        : "self_incorrect";

  if (
    input.selfAssessment === undefined &&
    first.evaluation === "uncertain" &&
    !requiresSelfAssessment(type)
  ) {
    throw new ValidationError("this exercise could not be evaluated");
  }

  return withTransaction((db) => {
    const previous = db
      .select({ evaluation: exerciseHistory.evaluation })
      .from(exerciseHistory)
      .where(eq(exerciseHistory.exerciseId, exerciseId))
      .all();
    const repeatedMistake =
      previous.some((row) => row.evaluation === "incorrect" || row.evaluation === "self_incorrect") &&
      (evaluation === "incorrect" || evaluation === "self_incorrect");

    const attemptId = `att-${exerciseId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    db.insert(exerciseHistory)
      .values({
        id: attemptId,
        exerciseType: type,
        module: MODULE,
        userAnswer: answer,
        expectedAnswer: JSON.stringify(accepted),
        evaluation,
        score: evaluation === "correct" || evaluation === "self_correct" ? 1 : 0,
        attemptAt: new Date(),
        createdAt: new Date(),
        exerciseId,
        topicId: exercise.topicId,
        hintsUsed,
        difficulty: exercise.difficulty,
        repeatedMistake,
      })
      .run();

    const exercisesTotal = Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(grammarExercises)
        .where(eq(grammarExercises.topicId, exercise.topicId))
        .all()[0].n,
    );

    const before = getMastery(exercise.topicId);
    const mastery = rebuildMastery(exercise.topicId, exercisesTotal);
    const newlyMastered = mastery.status === "mastered" && before?.status !== "mastered";

    // Topic progress follows the transparent rule: any attempt starts it, and
    // mastery completes it. Nothing else changes progress automatically.
    const progressRows = db
      .select()
      .from(learningProgress)
      .where(
        and(
          eq(learningProgress.module, MODULE),
          eq(learningProgress.activityType, ACTIVITY),
          eq(learningProgress.subjectId, exercise.topicId),
        ),
      )
      .limit(1)
      .all();

    if (mastery.status === "mastered") {
      if (progressRows.length === 0) {
        void progressRepo.upsert({
          module: MODULE,
          activityType: ACTIVITY,
          subjectId: exercise.topicId,
          status: "completed",
          completedAt: new Date(),
        });
      } else if (progressRows[0].status !== "completed") {
        void progressRepo.upsert({
          module: MODULE,
          activityType: ACTIVITY,
          subjectId: exercise.topicId,
          status: "completed",
          completedAt: new Date(),
        });
      }
    } else if (progressRows.length === 0) {
      void progressRepo.upsert({
        module: MODULE,
        activityType: ACTIVITY,
        subjectId: exercise.topicId,
        status: "in_progress",
      });
    }

    return {
      needsSelfAssessment: false,
      result: {
        attemptId,
        evaluation,
        matched: first.matched,
        correctAnswer: accepted[0],
        explanation: exercise.explanation,
        repeatedMistake,
      },
      mastery,
      newlyMastered,
    };
  });
}

function emptyMastery(topicId: string): TopicMastery {
  return {
    topicId,
    exercisesTotal: 0,
    exercisesAttempted: 0,
    exercisesCorrect: 0,
    attempts: 0,
    correct: 0,
    incorrect: 0,
    hintsUsed: 0,
    accuracy: 0,
    status: "not_started",
    masteredAt: null,
  };
}

export type { GrammarStats } from "@/grammar/grammarTypes";

export interface SeedResult {
  sourceExamples: number;
  topicsCovered: number;
  inserted: number;
  skipped: number;
  byType: Record<string, number>;
  topicsWithoutExercises: number;
}

/**
 * Derives exercise content from the licensed example sentences already stored
 * for grammar topics, and writes it to `grammar_exercises`.
 *
 * Deterministic and idempotent: the exercise id is derived from
 * (topic, type, source example), so re-running only fills gaps. No exercise
 * text, answer key or hint is authored here — all of it comes from
 * `deriveExercisesFromExample()` reading source rows.
 */
export function seedExercisesFromExamples(): SeedResult {
  const db = getDb();

  const examples = db
    .select({
      id: grammarExamples.id,
      topicId: grammarExamples.topicId,
      german: grammarExamples.german,
      english: grammarExamples.english,
      sourceId: grammarExamples.sourceId,
    })
    .from(grammarExamples)
    .all();

  const empty: SeedResult = {
    sourceExamples: 0,
    topicsCovered: 0,
    inserted: 0,
    skipped: 0,
    byType: {},
    topicsWithoutExercises: countTopicsWithoutExercises(),
  };
  if (examples.length === 0) return empty;

  const englishPool = Array.from(
    new Set(
      examples
        .map((row) => row.english?.trim())
        .filter((text): text is string => !!text && text.length > 15),
    ),
  ).slice(0, 200);

  const byTopic = new Map<string, typeof examples>();
  for (const row of examples) {
    const list = byTopic.get(row.topicId) ?? [];
    list.push(row);
    byTopic.set(row.topicId, list);
  }

  const result: SeedResult = {
    sourceExamples: examples.length,
    topicsCovered: byTopic.size,
    inserted: 0,
    skipped: 0,
    byType: {},
    topicsWithoutExercises: 0,
  };

  const order: ExerciseType[] = [
    "multiple_choice",
    "fill_blank",
    "sentence_order",
    "translate_de_en",
    "translate_en_de",
    "short_answer",
    "error_correction",
    "sentence_transformation",
  ];

  withTransaction((tx) => {
    for (const [topicId, rows] of byTopic) {
      const existing = new Set(
        tx
          .select({ id: grammarExercises.id })
          .from(grammarExercises)
          .where(eq(grammarExercises.topicId, topicId))
          .all()
          .map((row) => row.id),
      );

      rows.forEach((row, index) => {
        const derived = deriveExercisesFromExample(
          {
            german: row.german,
            english: row.english,
            sourceRef: `grammar_examples:${row.id}`,
            distractors: englishPool,
          },
          index,
        );

        for (const exercise of derived) {
          const id = `${topicId}::${exercise.exerciseType}::${row.id}`;
          if (existing.has(id)) {
            result.skipped += 1;
            continue;
          }
          existing.add(id);

          tx.insert(grammarExercises)
            .values({
              id,
              topicId,
              exerciseType: exercise.exerciseType,
              difficulty: exercise.difficulty,
              instruction: exercise.instruction,
              context: exercise.context,
              prompt: exercise.prompt,
              promptLanguage: exercise.promptLanguage,
              optionsJson: exercise.options ? JSON.stringify(exercise.options) : null,
              answerKeyJson: JSON.stringify(exercise.answerKey.accepted),
              explanation: exercise.explanation,
              hintsJson: JSON.stringify(exercise.hints),
              sourceId: row.sourceId ?? WIKTIONARY_SOURCE_ID,
              sourceRef: exercise.sourceRef,
              sortOrder: index * 10 + order.indexOf(exercise.exerciseType),
              createdAt: new Date(),
            })
            .run();

          result.inserted += 1;
          result.byType[exercise.exerciseType] =
            (result.byType[exercise.exerciseType] ?? 0) + 1;
        }
      });
    }
  });

  result.topicsWithoutExercises = countTopicsWithoutExercises();
  return result;
}

function countTopicsWithoutExercises(): number {
  const rows = getDb().all(sql`
    SELECT t.slug AS slug FROM grammar_topics t
    WHERE NOT EXISTS (SELECT 1 FROM grammar_exercises e WHERE e.topic_id = t.slug)
  `) as Array<{ slug: string }>;
  return rows.length;
}

const WIKTIONARY_SOURCE_ID = "wiktionary-de-kaikki";

/** Aggregate grammar exercise statistics for the module page. */
export function getGrammarStats(): GrammarStats {
  const db = getDb();

  const totalTopics = Number(
    db.select({ n: sql<number>`count(*)` }).from(grammarTopics).all()[0].n,
  );

  const masteryRows = db.select().from(grammarMastery).all();
  const statusByTopic = new Map(masteryRows.map((row) => [row.topicId, row.status]));

  let notStarted = 0;
  let inProgress = 0;
  let mastered = 0;
  let review = 0;
  for (const topic of db.select({ slug: grammarTopics.slug }).from(grammarTopics).all()) {
    const status = statusByTopic.get(topic.slug);
    if (status === "mastered") mastered += 1;
    else if (status === "review") review += 1;
    else if (status === "learning") inProgress += 1;
    else notStarted += 1;
  }

  const attempts = db.select().from(exerciseHistory).all();
  const correct = attempts.filter(
    (row) => row.evaluation === "correct" || row.evaluation === "self_correct",
  ).length;

  const exercised = new Set(
    attempts.map((row) => row.exerciseId).filter((id): id is string => !!id),
  );

  return {
    exercisesCompleted: exercised.size,
    accuracy: attempts.length > 0 ? correct / attempts.length : null,
    topicsNotStarted: notStarted,
    topicsInProgress: inProgress,
    topicsMastered: mastered,
    topicsNeedingReview: review,
    totalTopics,
  };
}

/** Mastery rows for a set of topics (used by the level rail). */
export function getMasteryForTopics(topicIds: string[]): Map<string, TopicMastery> {
  if (topicIds.length === 0) return new Map();
  const rows = getDb()
    .select()
    .from(grammarMastery)
    .where(inArray(grammarMastery.topicId, topicIds))
    .all();

  const map = new Map<string, TopicMastery>();
  for (const row of rows) {
    map.set(row.topicId, {
      topicId: row.topicId,
      exercisesTotal: row.exercisesTotal,
      exercisesAttempted: row.exercisesAttempted,
      exercisesCorrect: row.exercisesCorrect,
      attempts: row.attempts,
      correct: row.correct,
      incorrect: row.incorrect,
      hintsUsed: row.hintsUsed,
      accuracy: row.accuracy,
      status: row.status as TopicMastery["status"],
      masteredAt: row.masteredAt ? row.masteredAt.toISOString() : null,
    });
  }
  return map;
}

export { desc };
