import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  grammarCategories,
  grammarExamples,
  grammarExplanations,
  grammarLevels,
  grammarMistakes,
  grammarSources,
  grammarTopicRelations,
  grammarTopics,
  learningProgress,
} from "@/db/schema";
import { NotFoundError } from "@/db/errors";
import { requireString } from "./shared";
import { progressRepo } from "./progressRepo";
import type {
  GrammarCategoryView,
  GrammarExplanationView,
  GrammarExampleView,
  GrammarLesson,
  GrammarLevelView,
  GrammarMistakeView,
  GrammarProgressStatus,
  GrammarRelationView,
  GrammarSourceRef,
  GrammarTopicSummary,
} from "@/grammar/grammarTypes";

/**
 * Grammar data access. The UI never queries directly — it calls the grammar
 * API, which calls this repository.
 *
 * Progress is stored in the existing `learning_progress` table
 * (module = 'grammar', activity_type = 'topic', subject_id = topic slug), so
 * grammar mastery shares one mechanism with every other module.
 */

const MODULE = "grammar";
const ACTIVITY = "topic";

type TopicRow = {
  slug: string;
  name: string;
  germanTerms: string | null;
  levelCode: string;
  levelTitle: string;
  categoryId: string;
  categoryName: string;
  shortDescription: string | null;
  difficulty: number;
  contentStatus: string;
};

function splitTerms(raw: string | null): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((term) => term.trim())
    .filter(Boolean);
}

function progressMap(): Map<string, GrammarProgressStatus> {
  const rows = getDb()
    .select({ subjectId: learningProgress.subjectId, status: learningProgress.status })
    .from(learningProgress)
    .where(
      and(eq(learningProgress.module, MODULE), eq(learningProgress.activityType, ACTIVITY)),
    )
    .all();

  const map = new Map<string, GrammarProgressStatus>();
  for (const row of rows) {
    if (row.subjectId) map.set(row.subjectId, row.status as GrammarProgressStatus);
  }
  return map;
}

function flagSets(): {
  explanation: Set<string>;
  examples: Set<string>;
  mistakes: Set<string>;
} {
  const db = getDb();
  return {
    explanation: new Set(
      db
        .select({ id: grammarExplanations.topicId })
        .from(grammarExplanations)
        .all()
        .map((row) => row.id),
    ),
    examples: new Set(
      db
        .select({ id: grammarExamples.topicId })
        .from(grammarExamples)
        .all()
        .map((row) => row.id),
    ),
    mistakes: new Set(
      db
        .select({ id: grammarMistakes.topicId })
        .from(grammarMistakes)
        .all()
        .map((row) => row.id),
    ),
  };
}

function summarize(row: TopicRow, flags: ReturnType<typeof flagSets>, progress: Map<string, GrammarProgressStatus>): GrammarTopicSummary {
  return {
    slug: row.slug,
    name: row.name,
    germanTerms: splitTerms(row.germanTerms),
    levelCode: row.levelCode,
    levelTitle: row.levelTitle,
    categoryId: row.categoryId,
    categoryName: row.categoryName,
    shortDescription: row.shortDescription,
    difficulty: row.difficulty,
    contentStatus: row.contentStatus,
    progress: progress.get(row.slug) ?? "not_started",
    hasExplanation: flags.explanation.has(row.slug),
    hasExamples: flags.examples.has(row.slug),
    hasMistakes: flags.mistakes.has(row.slug),
  };
}

const TOPIC_SELECT = sql`
  SELECT t.slug, t.name, t.german_terms AS germanTerms,
         t.level_code AS levelCode, l.title AS levelTitle,
         t.category_id AS categoryId, c.name AS categoryName,
         t.short_description AS shortDescription, t.difficulty,
         t.content_status AS contentStatus
  FROM grammar_topics t
  JOIN grammar_categories c ON c.id = t.category_id
  JOIN grammar_levels l ON l.code = t.level_code
`;

/** CEFR levels with real topic and completion counts. */
export function listLevels(): GrammarLevelView[] {
  const db = getDb();
  const levels = db.select().from(grammarLevels).orderBy(grammarLevels.sortOrder).all();
  const flags = flagSets();
  void flags;

  const counts = db
    .select({ level: grammarTopics.levelCode, total: sql<number>`count(*)` })
    .from(grammarTopics)
    .groupBy(grammarTopics.levelCode)
    .all();
  const countByLevel = new Map(counts.map((row) => [row.level, Number(row.total)]));

  const progress = progressMap();
  const completedByLevel = new Map<string, number>();
  const topicRows = db
    .select({ slug: grammarTopics.slug, level: grammarTopics.levelCode })
    .from(grammarTopics)
    .all();
  for (const row of topicRows) {
    if (progress.get(row.slug) === "completed") {
      completedByLevel.set(row.level, (completedByLevel.get(row.level) ?? 0) + 1);
    }
  }

  return levels.map((level) => ({
    code: level.code,
    title: level.title,
    description: level.description,
    topicCount: countByLevel.get(level.code) ?? 0,
    completedCount: completedByLevel.get(level.code) ?? 0,
  }));
}

/** Categories of one level (or all levels) with counts. */
export function listCategories(levelCode?: string): GrammarCategoryView[] {
  const db = getDb();
  const rows = db
    .select({
      id: grammarCategories.id,
      name: grammarCategories.name,
      description: grammarCategories.description,
      levelCode: grammarCategories.levelCode,
    })
    .from(grammarCategories)
    .where(levelCode ? eq(grammarCategories.levelCode, levelCode) : undefined)
    .orderBy(grammarCategories.sortOrder)
    .all();

  const counts = db
    .select({ category: grammarTopics.categoryId, total: sql<number>`count(*)` })
    .from(grammarTopics)
    .groupBy(grammarTopics.categoryId)
    .all();
  const countByCategory = new Map(counts.map((row) => [row.category, Number(row.total)]));

  const progress = progressMap();
  const topicRows = db
    .select({ slug: grammarTopics.slug, category: grammarTopics.categoryId })
    .from(grammarTopics)
    .all();
  const completedByCategory = new Map<string, number>();
  for (const row of topicRows) {
    if (progress.get(row.slug) === "completed") {
      completedByCategory.set(
        row.category,
        (completedByCategory.get(row.category) ?? 0) + 1,
      );
    }
  }

  return rows.map((row) => ({
    ...row,
    topicCount: countByCategory.get(row.id) ?? 0,
    completedCount: completedByCategory.get(row.id) ?? 0,
  }));
}

export interface TopicFilter {
  levelCode?: string;
  categoryId?: string;
  search?: string;
  limit?: number;
}

/**
 * Topic list with optional filtering and search.
 *
 * Search covers the topic name, slug, scope, German terminology and the
 * imported English explanation, and ranks exact name matches first.
 */
export function listTopics(filter: TopicFilter = {}): GrammarTopicSummary[] {
  const db = getDb();
  const limit = Math.min(Math.max(1, filter.limit ?? 200), 500);
  const query = (filter.search ?? "").trim().toLowerCase();

  const conditions: Array<ReturnType<typeof sql>> = [];
  if (filter.levelCode) {
    conditions.push(sql`t.level_code = ${filter.levelCode}`);
  }
  if (filter.categoryId) {
    conditions.push(sql`t.category_id = ${filter.categoryId}`);
  }
  if (query) {
    const contains = `%${query}%`;
    conditions.push(sql`(
      lower(t.name) LIKE ${contains}
      OR lower(t.slug) LIKE ${contains}
      OR lower(coalesce(t.short_description, '')) LIKE ${contains}
      OR lower(coalesce(t.german_terms, '')) LIKE ${contains}
      OR EXISTS (
        SELECT 1 FROM grammar_explanations e
        WHERE e.topic_id = t.id AND lower(e.english_explanation) LIKE ${contains}
      )
      OR EXISTS (
        SELECT 1 FROM grammar_explanations e
        WHERE e.topic_id = t.id AND lower(coalesce(e.german_terminology, '')) LIKE ${contains}
      )
      OR EXISTS (
        SELECT 1 FROM grammar_examples g
        WHERE g.topic_id = t.id AND lower(g.german) LIKE ${contains}
      )
    )`);
  }

  let whereClause = sql``;
  if (conditions.length > 0) {
    whereClause = sql`WHERE ${conditions[0]}`;
    for (let index = 1; index < conditions.length; index += 1) {
      whereClause = sql`${whereClause} AND ${conditions[index]}`;
    }
  }

  const orderClause = query
    ? sql`ORDER BY
        CASE
          WHEN lower(t.name) = ${query} THEN 0
          WHEN lower(t.name) LIKE ${`${query}%`} THEN 1
          WHEN lower(t.name) LIKE ${`%${query}%`} THEN 2
          ELSE 3
        END,
        l.sort_order, c.sort_order, t.sort_order`
    : sql`ORDER BY l.sort_order, c.sort_order, t.sort_order`;

  const rows = db.all(sql`
    ${TOPIC_SELECT}
    ${whereClause}
    ${orderClause}
    LIMIT ${limit}
  `) as TopicRow[];

  const flags = flagSets();
  const progress = progressMap();
  return rows.map((row) => summarize(row, flags, progress));
}

function sourceRef(sourceId: string | null): GrammarSourceRef | null {
  if (!sourceId) return null;
  const rows = getDb()
    .select()
    .from(grammarSources)
    .where(eq(grammarSources.id, sourceId))
    .limit(1)
    .all();
  if (rows.length === 0) return null;
  return {
    name: rows[0].name,
    license: rows[0].license,
    attribution: rows[0].attribution,
    url: rows[0].url,
  };
}

/** Full lesson payload for one topic. Null when the slug does not exist. */
export function getLesson(slug: string): GrammarLesson | null {
  const normalized = requireString(slug, "slug", 120);
  const db = getDb();

  const rows = db.all(sql`
    ${TOPIC_SELECT}
    WHERE t.slug = ${normalized}
    LIMIT 1
  `) as TopicRow[];
  if (rows.length === 0) return null;

  const flags = flagSets();
  const progress = progressMap();
  const topic = summarize(rows[0], flags, progress);

  const explanationRows = db
    .select()
    .from(grammarExplanations)
    .where(eq(grammarExplanations.topicId, normalized))
    .limit(1)
    .all();
  const explanation: GrammarExplanationView | null =
    explanationRows.length > 0
      ? {
          english: explanationRows[0].englishExplanation,
          germanTerminology: explanationRows[0].germanTerminology,
          whenWhy: explanationRows[0].whenWhy,
          formula: explanationRows[0].formula,
          conditions: explanationRows[0].conditions,
          exceptions: explanationRows[0].exceptions,
          source: sourceRef(explanationRows[0].sourceId),
        }
      : null;

  const exampleRows = db
    .select()
    .from(grammarExamples)
    .where(eq(grammarExamples.topicId, normalized))
    .orderBy(asc(grammarExamples.sortOrder))
    .all();
  const examples: GrammarExampleView[] = exampleRows.map((row) => ({
    german: row.german,
    english: row.english,
    explanation: row.explanation,
    highlight: row.highlight,
    source: sourceRef(row.sourceId),
  }));

  const mistakeRows = db
    .select()
    .from(grammarMistakes)
    .where(eq(grammarMistakes.topicId, normalized))
    .all();
  const mistakes: GrammarMistakeView[] = mistakeRows.map((row) => ({
    incorrect: row.incorrect,
    correct: row.correct,
    explanation: row.explanation,
    ruleText: row.ruleText,
  }));

  const relationRows = db
    .select({
      type: grammarTopicRelations.relationType,
      slug: grammarTopics.slug,
      name: grammarTopics.name,
      levelCode: grammarTopics.levelCode,
    })
    .from(grammarTopicRelations)
    .innerJoin(grammarTopics, eq(grammarTopics.id, grammarTopicRelations.targetTopicId))
    .where(eq(grammarTopicRelations.topicId, normalized))
    .all();

  const prerequisites: GrammarRelationView[] = relationRows.filter(
    (row) => row.type === "prerequisite",
  );
  const related: GrammarRelationView[] = relationRows.filter(
    (row) => row.type !== "prerequisite",
  );

  return {
    topic,
    explanation,
    examples,
    mistakes,
    prerequisites,
    related,
  };
}

/**
 * Records topic progress. `completed` also stamps `completed_at`; moving a
 * topic back to `in_progress`/`not_started` clears it. Nothing is ever marked
 * mastered automatically.
 */
export async function setTopicProgress(
  slug: string,
  status: GrammarProgressStatus,
): Promise<GrammarProgressStatus> {
  const normalized = requireString(slug, "slug", 120);
  const exists = getDb()
    .select({ slug: grammarTopics.slug })
    .from(grammarTopics)
    .where(eq(grammarTopics.slug, normalized))
    .limit(1)
    .all();
  if (exists.length === 0) throw new NotFoundError("grammar topic", normalized);

  await progressRepo.upsert({
    module: MODULE,
    activityType: ACTIVITY,
    subjectId: normalized,
    status: status === "completed" ? "completed" : status === "in_progress" ? "in_progress" : "not_started",
    completedAt: status === "completed" ? new Date() : null,
  });

  return status;
}
