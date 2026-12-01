import { asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  grammarCategories,
  grammarExamples,
  grammarExplanations,
  grammarLevels,
  grammarMistakes,
  grammarSources,
  grammarTopicRelations,
  grammarTopics,
  dictionaryExamples,
  dictionaryEntries,
} from "@/db/schema";
import { CURRICULUM, GERMAN_TERMS, flattenCurriculum } from "./curriculum";
import { CEFR_LEVELS, WIKIPEDIA_SOURCE, WIKTIONARY_SOURCE } from "./sources";

/**
 * Grammar content import.
 *
 * `importCurriculum()` writes the A1–C2 structure (levels, categories, topics,
 * prerequisites) and is idempotent — it upserts by slug, so a later revision
 * of the curriculum never deletes topics or user progress.
 *
 * `importExplanations()` and `importExamples()` attach licensed content to
 * topics. A topic with no approved source simply stays `structure_only`;
 * nothing is generated to fill the gap.
 */

const now = () => new Date();
const slugCache = new Map<string, string>();

function ensureSource(source: {
  id: string;
  name: string;
  url: string;
  license: string;
  licenseUrl: string;
  attribution: string;
}): void {
  const db = getDb();
  const existing = db
    .select({ id: grammarSources.id })
    .from(grammarSources)
    .where(eq(grammarSources.id, source.id))
    .limit(1)
    .all();
  if (existing.length > 0) return;

  db.insert(grammarSources)
    .values({
      id: source.id,
      name: source.name,
      url: source.url,
      license: source.license,
      licenseUrl: source.licenseUrl,
      attribution: source.attribution,
      retrievedAt: now(),
    })
    .run();
}

export interface CurriculumImportResult {
  levels: number;
  categories: number;
  topics: number;
  relations: number;
}

/** Writes (and updates) the curriculum structure. Never deletes. */
export function importCurriculum(): CurriculumImportResult {
  const db = getDb();
  ensureSource(WIKIPEDIA_SOURCE);
  ensureSource(WIKTIONARY_SOURCE);

  const result: CurriculumImportResult = { levels: 0, categories: 0, topics: 0, relations: 0 };
  const timestamp = now();

  withTransaction((tx) => {
    CURRICULUM.forEach((level, levelIndex) => {
      const existingLevel = tx
        .select({ code: grammarLevels.code })
        .from(grammarLevels)
        .where(eq(grammarLevels.code, level.code))
        .limit(1)
        .all();

      if (existingLevel.length === 0) {
        tx.insert(grammarLevels)
          .values({
            code: level.code,
            title: level.title,
            description: level.description,
            sortOrder: levelIndex,
          })
          .run();
        result.levels += 1;
      }

      level.categories.forEach((category, categoryIndex) => {
        const categoryId = `${level.code}-${slugify(category.name)}`;
        const existingCategory = tx
          .select({ id: grammarCategories.id })
          .from(grammarCategories)
          .where(eq(grammarCategories.id, categoryId))
          .limit(1)
          .all();

        if (existingCategory.length === 0) {
          tx.insert(grammarCategories)
            .values({
              id: categoryId,
              levelCode: level.code,
              name: category.name,
              description: category.description,
              sortOrder: categoryIndex,
            })
            .run();
          result.categories += 1;
        }

        category.topics.forEach((topic, topicIndex) => {
          const germanTerms = (GERMAN_TERMS[topic.slug] ?? []).join(", ") || null;
          const existingTopic = tx
            .select({ id: grammarTopics.id, germanTerms: grammarTopics.germanTerms })
            .from(grammarTopics)
            .where(eq(grammarTopics.slug, topic.slug))
            .limit(1)
            .all();

          if (existingTopic.length === 0) {
            tx.insert(grammarTopics)
              .values({
                id: topic.slug,
                categoryId,
                levelCode: level.code,
                slug: topic.slug,
                name: topic.name,
                germanTerms,
                shortDescription: topic.scope,
                difficulty: topic.difficulty,
                contentStatus: "structure_only",
                sourceId: null,
                sortOrder: topicIndex,
                createdAt: timestamp,
                updatedAt: timestamp,
              })
              .run();
            result.topics += 1;
          } else if (!existingTopic[0].germanTerms && germanTerms) {
            // Back-fill terminology added after the first import.
            tx.update(grammarTopics)
              .set({ germanTerms, updatedAt: timestamp })
              .where(eq(grammarTopics.slug, topic.slug))
              .run();
          }
          slugCache.set(topic.slug, topic.slug);
        });
      });
    });

    // Prerequisite relations, resolved after every topic exists.
    const flat = flattenCurriculum();
    const known = new Set(flat.map((topic) => topic.slug));
    for (const topic of flat) {
      for (const prerequisite of topic.prerequisites ?? []) {
        if (!known.has(prerequisite)) continue;
        const inserted = tx
          .insert(grammarTopicRelations)
          .values({
            id: `${topic.slug}::prerequisite::${prerequisite}`,
            topicId: topic.slug,
            relationType: "prerequisite",
            targetTopicId: prerequisite,
          })
          .onConflictDoNothing()
          .run();
        if (Number(inserted.changes ?? 0) > 0) result.relations += 1;
      }
    }
  });

  return result;
}

/**
 * Attaches an English explanation to a topic.
 * The same source article is assigned to **one topic only**, so no explanation
 * text is duplicated across the curriculum.
 */
export function importExplanations(
  explanations: Map<string, string>,
): { attached: number; skippedDuplicate: number; missingSource: number } {
  const flat = flattenCurriculum();
  const seenTitles = new Set<string>();
  let attached = 0;
  let skippedDuplicate = 0;
  let missingSource = 0;

  withTransaction((tx) => {
    for (const topic of flat) {
      if (!topic.wikipedia) continue;
      const text = explanations.get(topic.wikipedia);
      if (!text || text.trim().length === 0) {
        missingSource += 1;
        continue;
      }
      if (seenTitles.has(topic.wikipedia)) {
        skippedDuplicate += 1;
        continue;
      }
      seenTitles.add(topic.wikipedia);

      const existing = tx
        .select({ id: grammarExplanations.id })
        .from(grammarExplanations)
        .where(eq(grammarExplanations.topicId, topic.slug))
        .limit(1)
        .all();
      if (existing.length > 0) continue;

      tx.insert(grammarExplanations)
        .values({
          id: `exp-${topic.slug}`,
          topicId: topic.slug,
          language: "en",
          englishExplanation: text.trim(),
          germanTerminology: null,
          whenWhy: null,
          formula: null,
          conditions: null,
          exceptions: null,
          sourceId: WIKIPEDIA_SOURCE.id,
          createdAt: now(),
        })
        .run();

      tx.update(grammarTopics)
        .set({ contentStatus: "explained", sourceId: WIKIPEDIA_SOURCE.id, updatedAt: now() })
        .where(eq(grammarTopics.slug, topic.slug))
        .run();
      attached += 1;
    }
  });

  return { attached, skippedDuplicate, missingSource };
}

/**
 * Copies example sentences for a topic's seed headwords out of the imported
 * dictionary dataset (same licensed source as Task 06).
 */
export function importExamples(limitPerTopic = 4): {
  topicsWithExamples: number;
  examples: number;
} {
  const db = getDb();
  const flat = flattenCurriculum();
  const seeds = Array.from(
    new Set(flat.flatMap((topic) => topic.seeds ?? [])),
  );

  if (seeds.length === 0) return { topicsWithExamples: 0, examples: 0 };

  const entries = db
    .select({ id: dictionaryEntries.id, headword: dictionaryEntries.headword })
    .from(dictionaryEntries)
    .where(inArray(dictionaryEntries.headword, seeds))
    .all();
  const entryByHeadword = new Map(entries.map((row) => [row.headword, row.id]));

  let topicsWithExamples = 0;
  let examples = 0;

  withTransaction((tx) => {
    for (const topic of flat) {
      const topicSeeds = topic.seeds ?? [];
      if (topicSeeds.length === 0) continue;

      const entryIds = topicSeeds
        .map((seed) => entryByHeadword.get(seed))
        .filter((id): id is string => !!id);
      if (entryIds.length === 0) continue;

      const rows = tx
        .select({
          id: dictionaryExamples.id,
          german: dictionaryExamples.german,
          english: dictionaryExamples.english,
          sourceId: dictionaryExamples.sourceId,
        })
        .from(dictionaryExamples)
        .where(inArray(dictionaryExamples.entryId, entryIds))
        .orderBy(asc(dictionaryExamples.position))
        .limit(limitPerTopic)
        .all();
      if (rows.length === 0) continue;

      const already = tx
        .select({ id: grammarExamples.id })
        .from(grammarExamples)
        .where(eq(grammarExamples.topicId, topic.slug))
        .limit(1)
        .all();
      if (already.length > 0) continue;

      rows.forEach((row, index) => {
        tx.insert(grammarExamples)
          .values({
            id: `ex-${topic.slug}-${index}`,
            topicId: topic.slug,
            german: row.german,
            english: row.english,
            explanation: null,
            highlight: null,
            sourceId: row.sourceId ?? WIKTIONARY_SOURCE.id,
            sortOrder: index,
          })
          .run();
        examples += 1;
      });
      topicsWithExamples += 1;
    }
  });

  return { topicsWithExamples, examples };
}

/* -------------------------------------------------------------- validation */

export interface ContentIssue {
  code: string;
  severity: "error" | "warning";
  topicSlug: string | null;
  detail: string;
}

export interface CoverageReport {
  levels: number;
  categories: number;
  topics: number;
  topicsByLevel: Record<string, number>;
  explanations: number;
  examples: number;
  examplesWithoutTranslation: number;
  commonMistakes: number;
  relations: number;
  sourceDistribution: Array<{ source: string; license: string; rows: number }>;
  topicsWithExplanation: number;
  topicsWithExamples: number;
  structureOnlyTopics: number;
  incompleteTopics: string[];
  issues: ContentIssue[];
  generatedAt: string;
}

/** Reads the imported content back and reports what is actually there. */
export function buildCoverageReport(): CoverageReport {
  const db = getDb();
  const flat = flattenCurriculum();

  const count = (table: Parameters<typeof sql>[0] extends never ? never : never) => table;
  void count;

  const scalar = (query: ReturnType<typeof sql>): number => {
    const rows = db.all(query) as Array<{ value: number | string }>;
    return Number(rows[0]?.value ?? 0);
  };

  const levels = scalar(sql`SELECT count(*) AS value FROM grammar_levels`);
  const categories = scalar(sql`SELECT count(*) AS value FROM grammar_categories`);
  const topics = scalar(sql`SELECT count(*) AS value FROM grammar_topics`);
  const explanations = scalar(sql`SELECT count(*) AS value FROM grammar_explanations`);
  const examples = scalar(sql`SELECT count(*) AS value FROM grammar_examples`);
  const examplesWithoutTranslation = scalar(
    sql`SELECT count(*) AS value FROM grammar_examples WHERE english IS NULL OR trim(english) = ''`,
  );
  const commonMistakes = scalar(sql`SELECT count(*) AS value FROM grammar_mistakes`);
  const relations = scalar(sql`SELECT count(*) AS value FROM grammar_topic_relations`);

  const levelRows = db.all(sql`
    SELECT level_code AS level, count(*) AS n FROM grammar_topics GROUP BY level_code
  `) as Array<{ level: string; n: number | string }>;
  const topicsByLevel: Record<string, number> = {};
  for (const code of CEFR_LEVELS) topicsByLevel[code] = 0;
  for (const row of levelRows) topicsByLevel[row.level] = Number(row.n);

  const explained = new Set(
    (db.all(sql`SELECT DISTINCT topic_id AS id FROM grammar_explanations`) as Array<{
      id: string;
    }>).map((row) => row.id),
  );
  const withExamples = new Set(
    (db.all(sql`SELECT DISTINCT topic_id AS id FROM grammar_examples`) as Array<{
      id: string;
    }>).map((row) => row.id),
  );

  const sourceRows = db.all(sql`
    SELECT s.name AS name, s.license AS license,
           (SELECT count(*) FROM grammar_explanations e WHERE e.source_id = s.id) +
           (SELECT count(*) FROM grammar_examples g WHERE g.source_id = s.id) AS rows
    FROM grammar_sources s
  `) as Array<{ name: string; license: string; rows: number | string }>;

  const issues: ContentIssue[] = [];
  const incompleteTopics: string[] = [];

  const topicRows = db.all(sql`
    SELECT slug, level_code AS level, category_id AS category, name, content_status AS status
    FROM grammar_topics
  `) as Array<{
    slug: string;
    level: string;
    category: string;
    name: string;
    status: string;
  }>;

  // Invalid CEFR levels.
  for (const row of topicRows) {
    if (!(CEFR_LEVELS as readonly string[]).includes(row.level)) {
      issues.push({
        code: "invalid_cefr_level",
        severity: "error",
        topicSlug: row.slug,
        detail: `level "${row.level}" is not A1–C2`,
      });
    }
  }

  // Duplicate topics within a category.
  const seen = new Set<string>();
  for (const row of topicRows) {
    const key = `${row.category}::${row.name.trim().toLowerCase()}`;
    if (seen.has(key)) {
      issues.push({
        code: "duplicate_topic",
        severity: "error",
        topicSlug: row.slug,
        detail: `duplicate name "${row.name}" in category ${row.category}`,
      });
    }
    seen.add(key);
  }

  // Missing explanations / examples / attribution.
  for (const topic of flat) {
    const hasExplanation = explained.has(topic.slug);
    const hasExamples = withExamples.has(topic.slug);
    if (!hasExplanation) incompleteTopics.push(topic.slug);

    if (!hasExplanation) {
      issues.push({
        code: "missing_explanation",
        severity: "warning",
        topicSlug: topic.slug,
        detail: "no approved explanation source imported",
      });
    }
    if (!hasExamples) {
      issues.push({
        code: "missing_examples",
        severity: "warning",
        topicSlug: topic.slug,
        detail: "no example sentences attached",
      });
    }
    if (!topic.wikipedia && !topic.seeds?.length) {
      issues.push({
        code: "no_source_mapped",
        severity: "warning",
        topicSlug: topic.slug,
        detail: "curriculum topic has no mapped source",
      });
    }
  }

  // Rows without source attribution.
  const unattributedExplanations = scalar(
    sql`SELECT count(*) AS value FROM grammar_explanations WHERE source_id IS NULL`,
  );
  const unattributedExamples = scalar(
    sql`SELECT count(*) AS value FROM grammar_examples WHERE source_id IS NULL`,
  );
  if (unattributedExplanations > 0) {
    issues.push({
      code: "missing_attribution",
      severity: "error",
      topicSlug: null,
      detail: `${unattributedExplanations} explanation(s) without a source`,
    });
  }
  if (unattributedExamples > 0) {
    issues.push({
      code: "missing_attribution",
      severity: "error",
      topicSlug: null,
      detail: `${unattributedExamples} example(s) without a source`,
    });
  }

  // Broken prerequisites (target missing or self-reference).
  const relationRows = db.all(sql`
    SELECT r.topic_id AS topic, r.target_topic_id AS target, r.relation_type AS type
    FROM grammar_topic_relations r
  `) as Array<{ topic: string; target: string; type: string }>;
  const topicSlugs = new Set(topicRows.map((row) => row.slug));
  for (const relation of relationRows) {
    if (!topicSlugs.has(relation.target)) {
      issues.push({
        code: "broken_relation",
        severity: "error",
        topicSlug: relation.topic,
        detail: `${relation.type} target "${relation.target}" does not exist`,
      });
    }
    if (relation.topic === relation.target) {
      issues.push({
        code: "self_reference",
        severity: "error",
        topicSlug: relation.topic,
        detail: `${relation.type} points at itself`,
      });
    }
  }

  // Prerequisites declared in the curriculum but never written.
  for (const topic of flat) {
    for (const prerequisite of topic.prerequisites ?? []) {
      if (!topicSlugs.has(prerequisite)) {
        issues.push({
          code: "missing_prerequisite",
          severity: "error",
          topicSlug: topic.slug,
          detail: `prerequisite "${prerequisite}" is not an imported topic`,
        });
      }
    }
  }

  // Structural consistency.
  for (const row of topicRows) {
    if (!row.category) {
      issues.push({
        code: "orphan_topic",
        severity: "error",
        topicSlug: row.slug,
        detail: "topic has no category",
      });
    }
  }
  const badExplanations = scalar(
    sql`SELECT count(*) AS value FROM grammar_explanations
        WHERE trim(english_explanation) = ''`,
  );
  if (badExplanations > 0) {
    issues.push({
      code: "empty_explanation",
      severity: "error",
      topicSlug: null,
      detail: `${badExplanations} explanation(s) have no text`,
    });
  }
  const badExamples = scalar(
    sql`SELECT count(*) AS value FROM grammar_examples WHERE trim(german) = ''`,
  );
  if (badExamples > 0) {
    issues.push({
      code: "empty_example",
      severity: "error",
      topicSlug: null,
      detail: `${badExamples} example(s) have no German sentence`,
    });
  }

  return {
    levels,
    categories,
    topics,
    topicsByLevel,
    explanations,
    examples,
    examplesWithoutTranslation,
    commonMistakes,
    relations,
    sourceDistribution: sourceRows.map((row) => ({
      source: row.name,
      license: row.license,
      rows: Number(row.rows),
    })),
    topicsWithExplanation: explained.size,
    topicsWithExamples: withExamples.size,
    structureOnlyTopics: topics - explained.size,
    incompleteTopics,
    issues,
    generatedAt: new Date().toISOString(),
  };
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}
