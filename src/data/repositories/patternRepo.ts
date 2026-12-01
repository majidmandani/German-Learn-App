import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  exerciseHistory,
  grammarTopics,
  patternCategories,
  patternExamples,
  patternGrammarLinks,
  patternMastery,
  patternRelations,
  sentencePatterns,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import { requireString } from "./shared";
import {
  computePatternMastery,
  evaluatePractice,
  derivePatternExercises,
  type PatternExercise,
  type PatternMasteryView,
} from "@/patterns/exercises";
import type { PatternMasteryStatus } from "@/patterns/exercises";

/**
 * Sentence-pattern delivery and practice persistence.
 *
 * Exercises are derived on read from the pattern's own imported content — no
 * exercise text is stored or generated. Attempts are appended to the shared
 * exercise log tagged with `pattern_id`; mastery counters are recomputed in
 * the same transaction as the attempt so they cannot drift.
 */

const MODULE = "patterns";

const parseArray = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

function parseSlots(
  raw: string | null,
): Array<{ name: string; description: string; optional: boolean }> {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => !!item && typeof item === "object")
      .map((item) => ({
        name: typeof item.name === "string" ? item.name : "slot",
        description:
          typeof item.description === "string" ? item.description : "Variable part",
        optional: item.optional === true,
      }));
  } catch {
    return [];
  }
}

export interface PatternListItem {
  id: string;
  title: string;
  germanTemplate: string;
  englishExplanation: string | null;
  cefrLevel: string | null;
  categorySlug: string;
  categoryName: string;
  register: string | null;
  exampleCount: number;
  status: PatternMasteryStatus;
  accuracy: number;
}

function masteryMap(): Map<string, { status: string; accuracy: number }> {
  const rows = getDb().select().from(patternMastery).all();
  return new Map(rows.map((row) => [row.patternId, { status: row.status, accuracy: row.accuracy }]));
}

export interface PatternListFilter {
  category?: string;
  cefr?: string;
  limit?: number;
}

/** Patterns for the selected category/level, with per-pattern progress. */
export function listPatterns(filter: PatternListFilter = {}): PatternListItem[] {
  const db = getDb();
  const limit = Math.min(Math.max(1, filter.limit ?? 200), 500);

  const conditions: Array<ReturnType<typeof sql>> = [];
  if (filter.category) conditions.push(sql`p.category_id = ${filter.category}`);
  if (filter.cefr) conditions.push(sql`p.cefr_level = ${filter.cefr}`);

  let where = sql``;
  if (conditions.length > 0) {
    where = sql`WHERE ${conditions[0]}`;
    for (let index = 1; index < conditions.length; index += 1) {
      where = sql`${where} AND ${conditions[index]}`;
    }
  }

  const rows = db.all(sql`
    SELECT p.id, p.title, p.german_template AS germanTemplate,
           p.english_explanation AS englishExplanation,
           p.cefr_level AS cefrLevel, p.register,
           c.slug AS categorySlug, c.name AS categoryName,
           (SELECT count(*) FROM pattern_examples e WHERE e.pattern_id = p.id) AS exampleCount
    FROM sentence_patterns p
    JOIN pattern_categories c ON c.id = p.category_id
    ${where}
    ORDER BY c.sort_order, p.sort_order
    LIMIT ${limit}
  `) as Array<Omit<PatternListItem, "status" | "accuracy">>;

  const mastery = masteryMap();
  return rows.map((row) => ({
    ...row,
    status: (mastery.get(row.id)?.status ?? "not_started") as PatternMasteryStatus,
    accuracy: mastery.get(row.id)?.accuracy ?? 0,
  }));
}

export interface PatternCategoryView {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  defaultCefr: string | null;
  patternCount: number;
  completedCount: number;
}

export function listPatternCategories(): PatternCategoryView[] {
  const db = getDb();
  const rows = db
    .select()
    .from(patternCategories)
    .orderBy(patternCategories.sortOrder)
    .all();

  const counts = db
    .select({ category: sentencePatterns.categoryId, n: sql<number>`count(*)` })
    .from(sentencePatterns)
    .groupBy(sentencePatterns.categoryId)
    .all();
  const countByCategory = new Map(counts.map((row) => [row.category, Number(row.n)]));

  const mastery = masteryMap();
  const patternRows = db
    .select({ id: sentencePatterns.id, category: sentencePatterns.categoryId })
    .from(sentencePatterns)
    .all();
  const completedByCategory = new Map<string, number>();
  for (const row of patternRows) {
    if (mastery.get(row.id)?.status === "mastered") {
      completedByCategory.set(
        row.category,
        (completedByCategory.get(row.category) ?? 0) + 1,
      );
    }
  }

  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description,
    defaultCefr: row.defaultCefr,
    patternCount: countByCategory.get(row.id) ?? 0,
    completedCount: completedByCategory.get(row.id) ?? 0,
  }));
}

export interface PatternDetail {
  pattern: {
    id: string;
    title: string;
    purpose: string;
    contextOfUse: string | null;
    germanTemplate: string;
    englishExplanation: string | null;
    register: string | null;
    slots: Array<{ name: string; description: string; optional: boolean }>;
    cefrLevel: string | null;
    levelSource: string;
    verification: string;
    audioAvailable: boolean;
    categoryName: string;
    categorySlug: string;
    sourceName: string | null;
    sourceLicense: string | null;
    sourceAttribution: string | null;
  };
  examples: Array<{ german: string; english: string | null; position: number }>;
  variants: Array<{ german: string; english: string | null; register: string }>;
  mistakes: Array<{ incorrect: string; correct: string; explanation: string }>;
  grammarTopics: Array<{ slug: string; name: string; levelCode: string }>;
  related: Array<{ id: string; title: string; cefrLevel: string | null }>;
  mastery: PatternMasteryView | null;
  exercises: PatternExercise[];
}

function masteryFor(patternId: string): PatternMasteryView | null {
  const rows = getDb()
    .select()
    .from(patternMastery)
    .where(eq(patternMastery.patternId, patternId))
    .limit(1)
    .all();
  if (rows.length === 0) return null;
  const row = rows[0];
  return {
    patternId: row.patternId,
    exercisesTotal: row.exercisesTotal,
    attempts: row.attempts,
    correct: row.correct,
    incorrect: row.incorrect,
    repeatedMistakes: row.repeatedMistakes,
    accuracy: row.accuracy,
    status: row.status as PatternMasteryStatus,
    practicedAt: row.practicedAt ? row.practicedAt.toISOString() : null,
    masteredAt: row.masteredAt ? row.masteredAt.toISOString() : null,
  };
}

/** Full pattern detail: content, examples, links, mastery and derived exercises. */
export function getPatternDetail(id: string): PatternDetail | null {
  const normalized = requireString(id, "id", 120);
  const db = getDb();

  const rows = db.all(sql`
    SELECT p.id, p.title, p.purpose,
           p.context_of_use AS contextOfUse,
           p.german_template AS germanTemplate,
           p.english_explanation AS englishExplanation,
           p.register, p.slots_json AS slotsJson,
           p.cefr_level AS cefrLevel, p.level_source AS levelSource,
           p.verification,
           c.name AS categoryName, c.slug AS categorySlug,
           s.name AS sourceName, s.license AS sourceLicense,
           s.attribution AS sourceAttribution
    FROM sentence_patterns p
    JOIN pattern_categories c ON c.id = p.category_id
    LEFT JOIN pattern_sources s ON s.id = p.source_id
    WHERE p.id = ${normalized}
    LIMIT 1
  `) as Array<Record<string, unknown>>;
  if (rows.length === 0) return null;
  const row = rows[0];

  const examples = db
    .select()
    .from(patternExamples)
    .where(sql`pattern_id = ${normalized}`)
    .orderBy(sql`position`)
    .all();

  const grammarLinks = db
    .select({ slug: grammarTopics.slug, name: grammarTopics.name, levelCode: grammarTopics.levelCode })
    .from(patternGrammarLinks)
    .innerJoin(grammarTopics, eq(grammarTopics.slug, patternGrammarLinks.topicSlug))
    .where(eq(patternGrammarLinks.patternId, normalized))
    .all();

  const relationIds = db
    .select({ target: patternRelations.targetPatternId })
    .from(patternRelations)
    .where(eq(patternRelations.patternId, normalized))
    .all()
    .map((item) => item.target);

  const related = relationIds.length
    ? db
        .select({
          id: sentencePatterns.id,
          title: sentencePatterns.title,
          cefrLevel: sentencePatterns.cefrLevel,
        })
        .from(sentencePatterns)
        .where(inArray(sentencePatterns.id, relationIds))
        .all()
    : [];

  const exercises = derivePatternExercises({
    id: normalized,
    germanTemplate: String(row.germanTemplate ?? ""),
    purpose: String(row.purpose ?? ""),
    examples: examples.map((example) => ({
      german: example.german,
      english: example.english,
      sourceRef: `pattern_examples:${example.id}`,
    })),
  });

  return {
    pattern: {
      id: normalized,
      title: String(row.title ?? ""),
      purpose: String(row.purpose ?? ""),
      contextOfUse: (row.contextOfUse as string | null) ?? null,
      germanTemplate: String(row.germanTemplate ?? ""),
      englishExplanation: (row.englishExplanation as string | null) ?? null,
      register: (row.register as string | null) ?? null,
      slots: parseSlots(row.slotsJson as string | null),
      cefrLevel: (row.cefrLevel as string | null) ?? null,
      levelSource: String(row.levelSource ?? "curriculum_default"),
      verification: String(row.verification ?? "source_verified"),
      audioAvailable: false, // no native audio exists in the source
      categoryName: String(row.categoryName ?? ""),
      categorySlug: String(row.categorySlug ?? ""),
      sourceName: (row.sourceName as string | null) ?? null,
      sourceLicense: (row.sourceLicense as string | null) ?? null,
      sourceAttribution: (row.sourceAttribution as string | null) ?? null,
    },
    examples: examples.map((example) => ({
      german: example.german,
      english: example.english,
      position: example.position,
    })),
    variants: [],
    mistakes: [],
    grammarTopics: grammarLinks,
    related,
    mastery: masteryFor(normalized),
    exercises,
  };
}

export interface PracticeResult {
  evaluation: "correct" | "incorrect" | "uncertain";
  kind: string;
  message: string;
  missing: string[];
  extra: string[];
  modelAnswer: string;
  repeatedMistake: boolean;
  mastery: PatternMasteryView;
}

/**
 * Records one practice attempt and recomputes the pattern's mastery in the
 * same transaction. Nothing is written for a view — only explicit answers.
 */
export function submitPatternPractice(input: {
  patternId: string;
  exerciseId: string;
  answer: string;
}): PracticeResult {
  const patternId = requireString(input.patternId, "patternId", 120);
  const exerciseId = requireString(input.exerciseId, "exerciseId", 200);
  const answer = typeof input.answer === "string" ? input.answer : "";

  const detail = getPatternDetail(patternId);
  if (!detail) throw new NotFoundError("sentence pattern", patternId);
  const exercise = detail.exercises.find((item) => item.id === exerciseId);
  if (!exercise) throw new NotFoundError("pattern exercise", exerciseId);

  const feedback = evaluatePractice(exercise, answer);
  const correct = feedback.evaluation === "correct";

  return withTransaction((db) => {
    const previous = db
      .select({ evaluation: exerciseHistory.evaluation })
      .from(exerciseHistory)
      .where(eq(exerciseHistory.exerciseRef, exerciseId))
      .all();
    const repeatedMistake =
      !correct &&
      previous.some(
        (row) => row.evaluation === "incorrect" || row.evaluation === "self_incorrect",
      );

    const attemptId = `pat-${exerciseId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const at = new Date();
    db.insert(exerciseHistory)
      .values({
        id: attemptId,
        exerciseType: exercise.exerciseType,
        module: MODULE,
        userAnswer: answer,
        expectedAnswer: JSON.stringify(exercise.accepted),
        evaluation: feedback.evaluation,
        score: correct ? 1 : 0,
        attemptAt: at,
        createdAt: at,
        patternId,
        exerciseRef: exerciseId,
        difficulty: exercise.difficulty,
        repeatedMistake,
      })
      .run();

    const attempts = db
      .select()
      .from(exerciseHistory)
      .where(eq(exerciseHistory.patternId, patternId))
      .all();
    const correctCount = attempts.filter((row) => row.evaluation === "correct").length;
    const incorrectCount = attempts.length - correctCount;
    const repeated = attempts.filter((row) => row.repeatedMistake).length;
    const accuracy = attempts.length > 0 ? correctCount / attempts.length : 0;
    const status = computePatternMastery({
      attempts: attempts.length,
      correct: correctCount,
      exercisesTotal: detail.exercises.length,
    });

    const existing = db
      .select()
      .from(patternMastery)
      .where(eq(patternMastery.patternId, patternId))
      .limit(1)
      .all();

    const values = {
      patternId,
      exercisesTotal: detail.exercises.length,
      attempts: attempts.length,
      correct: correctCount,
      incorrect: incorrectCount,
      repeatedMistakes: repeated,
      accuracy,
      status,
      practicedAt: at,
      masteredAt:
        status === "mastered" ? (existing[0]?.masteredAt ?? at) : null,
      updatedAt: at,
    };

    if (existing.length === 0) db.insert(patternMastery).values(values).run();
    else
      db.update(patternMastery)
        .set(values)
        .where(eq(patternMastery.patternId, patternId))
        .run();

    return {
      evaluation: feedback.evaluation,
      kind: feedback.kind,
      message: feedback.message,
      missing: feedback.missing,
      extra: feedback.extra,
      modelAnswer: exercise.answer,
      repeatedMistake,
      mastery: {
        patternId,
        exercisesTotal: detail.exercises.length,
        attempts: attempts.length,
        correct: correctCount,
        incorrect: incorrectCount,
        repeatedMistakes: repeated,
        accuracy,
        status,
        practicedAt: at.toISOString(),
        masteredAt: values.masteredAt ? values.masteredAt.toISOString() : null,
      },
    };
  });
}

export interface PatternStats {
  patterns: number;
  practiced: number;
  mastered: number;
  needingReview: number;
  attempts: number;
  accuracy: number | null;
}

export function getPatternStats(): PatternStats {
  const db = getDb();
  const patterns = Number(
    db.select({ n: sql<number>`count(*)` }).from(sentencePatterns).all()[0].n,
  );
  const mastery = db.select().from(patternMastery).all();

  const attemptsRows = db
    .select({ n: sql<number>`count(*)`, correct: sql<number>`sum(score)` })
    .from(exerciseHistory)
    .where(eq(exerciseHistory.module, MODULE))
    .all();
  const attempts = Number(attemptsRows[0]?.n ?? 0);
  const correct = Number(attemptsRows[0]?.correct ?? 0);

  return {
    patterns,
    practiced: mastery.filter((row) => row.status !== "not_started").length,
    mastered: mastery.filter((row) => row.status === "mastered").length,
    needingReview: mastery.filter((row) => row.status === "review").length,
    attempts,
    accuracy: attempts > 0 ? correct / attempts : null,
  };
}

export { desc, asc, and };
