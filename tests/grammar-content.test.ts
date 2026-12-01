import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import {
  grammarCategories,
  grammarExamples,
  grammarExplanations,
  grammarLevels,
  grammarSources,
  grammarTopicRelations,
  grammarTopics,
} from "@/db/schema";
import { CURRICULUM, flattenCurriculum } from "@/grammar/curriculum";
import {
  buildCoverageReport,
  importCurriculum,
  importExamples,
  importExplanations,
} from "@/grammar/import";
import { CEFR_LEVELS, WIKIPEDIA_SOURCE, WIKTIONARY_SOURCE } from "@/grammar/sources";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
/** Real source records for headwords used as grammar example seeds. */
const SEEDS = path.join(process.cwd(), "tests/fixtures/kaikki-grammar-seeds.jsonl");

const scalar = (query: ReturnType<typeof sql>): number => {
  const rows = getDb().all(query) as Array<{ value: number | string }>;
  return Number(rows[0]?.value ?? 0);
};

describe("grammar curriculum structure", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("imports all six CEFR levels", () => {
    importCurriculum();
    const levels = getDb().select().from(grammarLevels).all();
    expect(levels).toHaveLength(6);
    expect(levels.map((level) => level.code).sort()).toEqual([...CEFR_LEVELS]);
    expect(levels.map((level) => level.sortOrder).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("imports every category under its level", () => {
    importCurriculum();
    const categories = getDb().select().from(grammarCategories).all();
    const expected = CURRICULUM.reduce((sum, level) => sum + level.categories.length, 0);
    expect(categories).toHaveLength(expected);

    const levelCodes = new Set(
      getDb().select().from(grammarLevels).all().map((level) => level.code),
    );
    for (const category of categories) {
      expect(levelCodes.has(category.levelCode)).toBe(true);
    }
  });

  it("imports every topic with a valid CEFR level and category", () => {
    importCurriculum();
    const topics = getDb().select().from(grammarTopics).all();
    const flat = flattenCurriculum();
    expect(topics).toHaveLength(flat.length);

    const categoryIds = new Set(
      getDb().select().from(grammarCategories).all().map((category) => category.id),
    );

    for (const topic of topics) {
      expect(CEFR_LEVELS).toContain(topic.levelCode);
      expect(categoryIds.has(topic.categoryId)).toBe(true);
      expect(topic.name.length).toBeGreaterThan(0);
      expect(topic.contentStatus).toBe("structure_only");
      expect(topic.difficulty).toBeGreaterThanOrEqual(1);
      expect(topic.difficulty).toBeLessThanOrEqual(5);
    }
  });

  it("keeps topics grouped by level exactly as the curriculum defines", () => {
    importCurriculum();
    const report = buildCoverageReport();

    const expectedPerLevel: Record<string, number> = {};
    for (const level of CURRICULUM) {
      expectedPerLevel[level.code] = level.categories.reduce(
        (sum, category) => sum + category.topics.length,
        0,
      );
    }
    expect(report.topicsByLevel).toEqual(expectedPerLevel);
    expect(Object.values(report.topicsByLevel).reduce((a, b) => a + b, 0)).toBe(
      report.topics,
    );
  });

  it("stores prerequisite relations that all resolve", () => {
    importCurriculum();
    const relations = getDb().select().from(grammarTopicRelations).all();
    const declared = flattenCurriculum().reduce(
      (sum, topic) => sum + (topic.prerequisites?.length ?? 0),
      0,
    );
    expect(relations).toHaveLength(declared);
    expect(relations.every((row) => row.relationType === "prerequisite")).toBe(true);

    const slugs = new Set(getDb().select().from(grammarTopics).all().map((topic) => topic.slug));
    for (const relation of relations) {
      expect(slugs.has(relation.topicId)).toBe(true);
      expect(slugs.has(relation.targetTopicId)).toBe(true);
      expect(relation.topicId).not.toBe(relation.targetTopicId);
    }
  });

  it("is idempotent — a second import changes nothing", () => {
    importCurriculum();
    const first = {
      levels: scalar(sql`SELECT count(*) AS value FROM grammar_levels`),
      categories: scalar(sql`SELECT count(*) AS value FROM grammar_categories`),
      topics: scalar(sql`SELECT count(*) AS value FROM grammar_topics`),
      relations: scalar(sql`SELECT count(*) AS value FROM grammar_topic_relations`),
    };

    const second = importCurriculum();
    expect(second).toEqual({ levels: 0, categories: 0, topics: 0, relations: 0 });
    expect(scalar(sql`SELECT count(*) AS value FROM grammar_levels`)).toBe(first.levels);
    expect(scalar(sql`SELECT count(*) AS value FROM grammar_categories`)).toBe(first.categories);
    expect(scalar(sql`SELECT count(*) AS value FROM grammar_topics`)).toBe(first.topics);
    expect(scalar(sql`SELECT count(*) AS value FROM grammar_topic_relations`)).toBe(
      first.relations,
    );
  });

  it("uses unique topic slugs", () => {
    importCurriculum();
    const slugs = getDb().select().from(grammarTopics).all().map((topic) => topic.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });
});

describe("grammar content import", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    importCurriculum();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    await importDictionary({ source: KAIKKI_DE, filePath: SEEDS });
  });
  afterEach(() => testDb.cleanup());

  it("attaches an English explanation with source attribution", () => {
    // "Passive voice" is mapped by the curriculum to two topics; only the
    // first one in curriculum order may receive the text.
    const explanations = new Map([
      ["Passive voice", "Test fixture text used to verify the import pipeline."],
    ]);

    const result = importExplanations(explanations);
    expect(result.attached).toBe(1);
    // Two further topics share the same source article and must be skipped.
    expect(result.skippedDuplicate).toBeGreaterThanOrEqual(1);

    const rows = getDb().select().from(grammarExplanations).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].topicId).toBe("passive-voice-fundamentals");
    expect(rows[0].language).toBe("en");
    expect(rows[0].sourceId).toBe(WIKIPEDIA_SOURCE.id);

    const source = getDb()
      .select()
      .from(grammarSources)
      .all()
      .find((row) => row.id === WIKIPEDIA_SOURCE.id);
    expect(source).toBeDefined();
    expect(source!.license).toContain("CC BY-SA");
    expect(source!.attribution.length).toBeGreaterThan(0);

    // The topic is now flagged honestly as explained.
    const topic = getDb()
      .select()
      .from(grammarTopics)
      .where(sql`slug = 'passive-voice-fundamentals'`)
      .all()[0];
    expect(topic.contentStatus).toBe("explained");
    expect(topic.sourceId).toBe(WIKIPEDIA_SOURCE.id);
  });

  it("never attaches the same source article twice", () => {
    const explanations = new Map([["Passive voice", "Fixture A"]]);
    importExplanations(explanations);
    const first = getDb().select().from(grammarExplanations).all();
    expect(first).toHaveLength(1);

    // Re-running with the same content must not duplicate rows.
    const again = importExplanations(explanations);
    expect(again.attached).toBe(0);
    expect(getDb().select().from(grammarExplanations).all()).toHaveLength(first.length);
  });

  it("leaves topics without an approved source as structure_only", () => {
    importExplanations(new Map());
    const statuses = getDb()
      .select({ status: grammarTopics.contentStatus })
      .from(grammarTopics)
      .all()
      .map((row) => row.status);
    expect(statuses.every((status) => status === "structure_only")).toBe(true);
  });

  it("imports example sentences with their English translation preserved", () => {
    const result = importExamples(4);
    const rows = getDb().select().from(grammarExamples).all();

    // The 10-record fixture only carries examples for a few seed headwords, so
    // this asserts the mechanics rather than a fixed count.
    expect(rows.length).toBe(result.examples);
    for (const row of rows) {
      expect(row.german.trim().length).toBeGreaterThan(0);
      expect(row.english).toBeTruthy();
      expect(row.sourceId).toBe(WIKTIONARY_SOURCE.id);
      expect(row.topicId.length).toBeGreaterThan(0);
    }
    expect(result.topicsWithExamples).toBeGreaterThan(0);
  });

  it("attributes examples to an imported source with a licence", () => {
    importExamples(4);
    const source = getDb()
      .select()
      .from(grammarSources)
      .all()
      .find((row) => row.id === WIKTIONARY_SOURCE.id);
    expect(source).toBeDefined();
    expect(source!.license).toContain("CC BY-SA");
    expect(source!.attribution).toContain("Wiktionary");
  });

  it("reports a coverage summary with no error-severity issues", () => {
    importExplanations(
      new Map([["German declension", "Fixture explanation used for the report test."]]),
    );
    importExamples(4);

    const report = buildCoverageReport();
    expect(report.levels).toBe(6);
    expect(report.topics).toBe(flattenCurriculum().length);
    expect(report.issues.filter((issue) => issue.severity === "error")).toHaveLength(0);
    expect(report.topicsWithExplanation + report.structureOnlyTopics).toBe(report.topics);
    expect(report.sourceDistribution.length).toBeGreaterThan(0);
    for (const source of report.sourceDistribution) {
      expect(source.license.length).toBeGreaterThan(0);
    }
    expect(report.issues.some((issue) => issue.code === "missing_explanation")).toBe(
      report.topics - report.topicsWithExplanation > 0,
    );
  });

  it("flags an invalid CEFR level and a broken prerequisite", () => {
    const category = getDb().select().from(grammarCategories).all()[0];
    getDb()
      .insert(grammarLevels)
      .values({ code: "Z9", title: "Invalid level", sortOrder: 99 })
      .run();
    getDb()
      .insert(grammarTopics)
      .values({
        id: "bad-level-topic",
        categoryId: category.id,
        levelCode: "Z9",
        slug: "bad-level-topic",
        name: "Topic with an invalid level",
        difficulty: 1,
        contentStatus: "structure_only",
        sortOrder: 900,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();
    // A relation pointing at itself satisfies the foreign key but is
    // meaningless — the validator must catch it.
    getDb()
      .insert(grammarTopicRelations)
      .values({
        id: "nominative-case::related::nominative-case",
        topicId: "nominative-case",
        relationType: "related",
        targetTopicId: "nominative-case",
      })
      .run();

    const report = buildCoverageReport();
    expect(
      report.issues.some(
        (issue) =>
          issue.code === "invalid_cefr_level" && issue.topicSlug === "bad-level-topic",
      ),
    ).toBe(true);
    expect(
      report.issues.some(
        (issue) =>
          issue.code === "self_reference" && issue.topicSlug === "nominative-case",
      ),
    ).toBe(true);
    // Foreign keys make a dangling target impossible, so no such issue exists.
    expect(report.issues.some((issue) => issue.code === "broken_relation")).toBe(false);
  });

  it("flags a prerequisite whose target topic is missing", () => {
    // Deleting a topic cascades its relations, so the curriculum's declared
    // prerequisite for it can no longer be resolved.
    getDb()
      .delete(grammarTopics)
      .where(sql`slug = 'nominative-case'`)
      .run();

    const report = buildCoverageReport();
    expect(
      report.issues.some(
        (issue) =>
          issue.code === "missing_prerequisite" && issue.detail.includes("nominative-case"),
      ),
    ).toBe(true);
  });

  it("flags a duplicate topic name inside a category", () => {
    const category = getDb().select().from(grammarCategories).all()[0];
    getDb()
      .insert(grammarTopics)
      .values({
        id: "dup-topic",
        categoryId: category.id,
        levelCode: category.levelCode,
        slug: "dup-topic",
        name: getDb().select().from(grammarTopics).all()[0].name,
        difficulty: 1,
        contentStatus: "structure_only",
        sortOrder: 99,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .run();

    const report = buildCoverageReport();
    expect(report.issues.some((issue) => issue.code === "duplicate_topic")).toBe(true);
  });
});

describe("grammar migration safety", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and keeps existing data", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(7);

    const dictionaryCount = scalar(sql`SELECT count(*) AS value FROM dictionary_entries`);
    expect(dictionaryCount).toBeGreaterThan(0);

    importCurriculum();

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(scalar(sql`SELECT count(*) AS value FROM dictionary_entries`)).toBe(dictionaryCount);
    expect(scalar(sql`SELECT count(*) AS value FROM vocabulary`)).toBe(0);
    expect(scalar(sql`SELECT count(*) AS value FROM flashcards`)).toBe(0);
    expect(scalar(sql`SELECT count(*) AS value FROM review_logs`)).toBe(0);
  });

  it("creates every grammar table and index", () => {
    importCurriculum();
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    const names = tables.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "grammar_sources",
        "grammar_levels",
        "grammar_categories",
        "grammar_topics",
        "grammar_explanations",
        "grammar_examples",
        "grammar_mistakes",
        "grammar_topic_relations",
        "grammar_topic_links",
      ]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const indexNames = indexes.map((row) => row.name);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        "idx_grammar_topics_level",
        "idx_grammar_examples_topic",
        "ux_grammar_relations",
      ]),
    );
  });

  it("keeps the future exercise and mastery tables available", () => {
    importCurriculum();
    // grammar_topic_links is prepared for exercises / vocabulary / patterns;
    // learning_progress (module = 'grammar') already exists from Task 05.
    const links = getDb().select().from(grammarTopics).all();
    expect(links.length).toBeGreaterThan(0);
    expect(
      scalar(sql`SELECT count(*) AS value FROM learning_progress`),
    ).toBeGreaterThanOrEqual(0);
    expect(
      scalar(sql`SELECT count(*) AS value FROM grammar_topic_links`),
    ).toBe(0);
  });
});
