import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import {
  patternCategories,
  patternExamples,
  patternGrammarLinks,
  patternRelations,
  patternSources,
  sentencePatterns,
} from "@/db/schema";
import { PATTERN_CATEGORIES, CEFR_LEVELS } from "@/patterns/curriculum";
import { WIKIVOYAGE_PHRASEBOOK } from "@/patterns/sources";
import {
  buildPatternReport,
  importPatterns,
  parsePhrasebook,
  searchPatterns,
} from "@/patterns/import";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

/** A small excerpt in the exact format of the licensed source article. */
const FIXTURE = `
==Phrase list==
===Basics===
; What is your name? (formal) : Wie heißen Sie? (''vee HIGH-sun zee?'')
; What is your name? (informal) : Wie heißt du? (''vee HIGHST doo?'')
; My name is ______ . : Ich heiße ______ .
====Directions====
; How do I get to the station? : Wie komme ich zum Bahnhof? (''vee KOM-muh ikh tsoom BAHN-hohf?'')
; Turn left. : Links abbiegen.
====Eating====
; A table for two, please. : Ein Tisch für zwei Personen, bitte.
; left : links
===Vowels===
; au : like 'ow' in "how"
`;

describe("phrasebook parsing", () => {
  it("extracts German sentences with their English purpose", () => {
    const parsed = parsePhrasebook(FIXTURE);
    expect(parsed.length).toBeGreaterThanOrEqual(5);

    const directions = parsed.find((item) => item.german.startsWith("Wie komme ich"));
    expect(directions).toBeDefined();
    expect(directions!.purpose).toContain("How do I get to the station?");
    expect(directions!.category).toBe("directions");
    expect(directions!.section).toBe("Directions");
  });

  it("maps sections to curriculum categories", () => {
    const parsed = parsePhrasebook(FIXTURE);
    const categories = new Set(parsed.map((item) => item.category));
    expect(categories).toContain("introductions");
    expect(categories).toContain("directions");
    expect(categories).toContain("food-drinks");
    // Pronunciation notes are not sentence patterns.
    expect(categories.has("numbers-time")).toBe(false);
  });

  it("routes introduction phrases to the introductions category", () => {
    const parsed = parsePhrasebook(FIXTURE);
    const intro = parsed.find((item) => item.purpose.includes("What is your name"));
    expect(intro!.category).toBe("introductions");
  });

  it("drops single words, empty lines and unmapped sections", () => {
    const parsed = parsePhrasebook(FIXTURE);
    expect(parsed.some((item) => item.german === "links")).toBe(false);
    expect(parsed.some((item) => item.section === "Vowels")).toBe(false);
  });

  it("detects formal and informal register", () => {
    const parsed = parsePhrasebook(FIXTURE);
    expect(parsed.find((item) => item.purpose.includes("(formal)"))!.register).toBe("formal");
    expect(parsed.find((item) => item.purpose.includes("(informal)"))!.register).toBe("informal");
    expect(parsed.find((item) => item.german.startsWith("Links"))!.register).toBeNull();
  });

  it("removes wiki markup and pronunciation glosses", () => {
    const parsed = parsePhrasebook(
      "====Directions====\n; Test '''bold''' : '''Guten''' Tag. (''GOO-ten tahk'')\n",
    );
    expect(parsed).toHaveLength(1);
    expect(parsed[0].german).toBe("Guten Tag.");
    expect(parsed[0].german).not.toContain("''");
  });

  it("never produces duplicate patterns within a category", () => {
    const duplicate =
      "====Directions====\n; First wording : Ein Satz hier.\n; Second wording : Ein Satz hier.\n";
    expect(parsePhrasebook(duplicate)).toHaveLength(1);
  });
});

describe("pattern import", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("creates all curriculum categories regardless of source coverage", () => {
    importPatterns(parsePhrasebook(FIXTURE));
    const categories = getDb().select().from(patternCategories).all();
    expect(categories).toHaveLength(PATTERN_CATEGORIES.length);
    expect(categories.map((c) => c.slug).sort()).toEqual(
      PATTERN_CATEGORIES.map((c) => c.slug).sort(),
    );
  });

  it("imports patterns with source attribution and verification", () => {
    const result = importPatterns(parsePhrasebook(FIXTURE));
    expect(result.patterns).toBeGreaterThanOrEqual(5);

    const rows = getDb().select().from(sentencePatterns).all();
    expect(rows.length).toBe(result.patterns);
    for (const row of rows) {
      expect(row.sourceId).toBe(WIKIVOYAGE_PHRASEBOOK.id);
      expect(row.verification).toBe("source_verified");
      expect(row.germanTemplate.length).toBeGreaterThan(0);
      expect(row.englishExplanation).toBeTruthy();
      expect(CEFR_LEVELS).toContain(row.cefrLevel as (typeof CEFR_LEVELS)[number]);
      expect(row.levelSource).toBe("curriculum_default");
      // No audio exists in the source, so none may be claimed.
      expect(row.audioJson == null || row.audioJson === "null").toBe(true);
    }

    const source = getDb().select().from(patternSources).all()[0];
    expect(source.license).toContain("CC BY-SA");
    expect(source.attribution).toContain("Wikivoyage");
  });

  it("stores one example per pattern with its translation", () => {
    importPatterns(parsePhrasebook(FIXTURE));
    const examples = getDb().select().from(patternExamples).all();
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) {
      expect(example.german.length).toBeGreaterThan(0);
      expect(example.english).toBeTruthy();
      expect(example.sourceId).toBe(WIKIVOYAGE_PHRASEBOOK.id);
    }
  });

  it("is idempotent", () => {
    const first = importPatterns(parsePhrasebook(FIXTURE));
    const again = importPatterns(parsePhrasebook(FIXTURE));
    expect(again.patterns).toBe(0);
    expect(again.skipped).toBe(first.patterns);
    expect(getDb().select().from(sentencePatterns).all()).toHaveLength(first.patterns);
  });

  it("records variable slots for templates with placeholders", () => {
    importPatterns(parsePhrasebook(FIXTURE));
    const row = getDb()
      .select()
      .from(sentencePatterns)
      .all()
      .find((item) => item.germanTemplate.includes("______"));
    expect(row).toBeDefined();
    const slots = JSON.parse(row!.slotsJson as string) as unknown[];
    expect(slots.length).toBeGreaterThan(0);
  });
});

describe("pattern search and filtering", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
    importPatterns(parsePhrasebook(FIXTURE));
  });
  afterEach(() => testDb.cleanup());

  it("finds a pattern by German keyword", () => {
    const results = searchPatterns({ keyword: "Bahnhof" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].germanTemplate).toContain("Bahnhof");
  });

  it("finds a pattern by English purpose", () => {
    const results = searchPatterns({ keyword: "table for two" });
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].title.toLowerCase()).toContain("table for two");
  });

  it("ranks an exact title match first", () => {
    const results = searchPatterns({ keyword: "Turn left." });
    expect(results[0].title).toBe("Turn left.");
  });

  it("filters by category", () => {
    const directions = searchPatterns({ category: "directions" });
    expect(directions.length).toBeGreaterThan(0);
    expect(directions.every((item) => item.categorySlug === "directions")).toBe(true);
    expect(searchPatterns({ category: "job-interviews" })).toHaveLength(0);
  });

  it("filters by CEFR level", () => {
    const a1 = searchPatterns({ cefr: "A1" });
    expect(a1.length).toBeGreaterThan(0);
    expect(a1.every((item) => item.cefrLevel === "A1")).toBe(true);
  });

  it("combines filters", () => {
    const combined = searchPatterns({ category: "directions", cefr: "A1" });
    expect(combined.every((item) => item.categorySlug === "directions")).toBe(true);
    expect(searchPatterns({ category: "directions", cefr: "C2" })).toHaveLength(0);
  });

  it("returns nothing for a keyword that matches no pattern", () => {
    expect(searchPatterns({ keyword: "zzzqqq" })).toHaveLength(0);
    expect(searchPatterns({})).toHaveLength(
      getDb().select().from(sentencePatterns).all().length,
    );
  });

  it("is case-insensitive and handles German characters", () => {
    expect(searchPatterns({ keyword: "BAHNHOF" }).length).toBeGreaterThan(0);
    expect(searchPatterns({ keyword: "Bahnhof" }).length).toBe(
      searchPatterns({ keyword: "bahnhoF" }).length,
    );
  });
});

describe("pattern relationships", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
    importPatterns(parsePhrasebook(FIXTURE));
  });
  afterEach(() => testDb.cleanup());

  it("links patterns to existing grammar topics", () => {
    const links = getDb().select().from(patternGrammarLinks).all();
    // The fixture covers directions / greetings / food, which the curriculum
    // maps to grammar topics — but only when those grammar topics exist.
    const topics = new Set(
      (getDb().all(sql`SELECT slug FROM grammar_topics`) as Array<{ slug: string }>).map(
        (row) => row.slug,
      ),
    );
    for (const link of links) {
      expect(topics.has(link.topicSlug)).toBe(true);
      expect(link.patternId.length).toBeGreaterThan(0);
    }
  });

  it("rejects duplicate pattern-to-topic links", async () => {
    const { importCurriculum } = await import("@/grammar/import");
    importCurriculum();
    const result = importPatterns(parsePhrasebook(FIXTURE));
    expect(result.grammarLinks).toBeGreaterThan(0);

    const links = getDb().select().from(patternGrammarLinks).all();
    const keys = links.map((link) => `${link.patternId}::${link.topicSlug}`);
    expect(new Set(keys).size).toBe(keys.length);

    // Re-running must not duplicate them.
    importPatterns(parsePhrasebook(FIXTURE));
    const after = getDb().select().from(patternGrammarLinks).all();
    expect(after).toHaveLength(links.length);
  });

  it("supports pattern-to-pattern relations with a unique constraint", () => {
    const patterns = getDb().select().from(sentencePatterns).all();
    expect(patterns.length).toBeGreaterThan(1);

    getDb()
      .insert(patternRelations)
      .values({
        id: "rel-1",
        patternId: patterns[0].id,
        relationType: "related",
        targetPatternId: patterns[1].id,
      })
      .run();

    expect(() =>
      getDb()
        .insert(patternRelations)
        .values({
          id: "rel-2",
          patternId: patterns[0].id,
          relationType: "related",
          targetPatternId: patterns[1].id,
        })
        .run(),
    ).toThrow();

    expect(getDb().select().from(patternRelations).all()).toHaveLength(1);
  });
});

describe("pattern persistence and reporting", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and survives a restart", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(10);

    const result = importPatterns(parsePhrasebook(FIXTURE));
    expect(result.patterns).toBeGreaterThan(0);
    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(sentencePatterns).all()).toHaveLength(result.patterns);
    expect(getDb().select().from(patternExamples).all()).toHaveLength(result.examples);
    expect(getDb().select().from(patternCategories).all()).toHaveLength(
      PATTERN_CATEGORIES.length,
    );
  });

  it("creates the pattern tables and indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        "pattern_sources",
        "pattern_categories",
        "sentence_patterns",
        "pattern_examples",
        "pattern_relations",
        "pattern_grammar_links",
      ]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const names = indexes.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "idx_sentence_patterns_cefr",
        "idx_sentence_patterns_category",
        "ux_pattern_relations",
        "ux_pattern_grammar_links",
      ]),
    );
  });

  it("produces a coverage report from the actual rows", () => {
    importPatterns(parsePhrasebook(FIXTURE));
    const report = buildPatternReport();

    expect(report.patterns).toBe(getDb().select().from(sentencePatterns).all().length);
    expect(report.categories).toBe(PATTERN_CATEGORIES.length);
    expect(report.missingTranslations).toBe(0);
    expect(report.missingExamples).toBe(0);
    expect(report.invalidCefr).toBe(0);
    expect(report.duplicatePatterns).toBe(0);
    expect(report.unverified).toBe(0);
    expect(report.audioReferences).toBe(0);
    expect(report.sources).toHaveLength(1);
    expect(report.sources[0].license).toContain("CC BY-SA");
    expect(
      report.perCategory.reduce((sum, category) => sum + category.patterns, 0),
    ).toBe(report.patterns);
    expect(
      Object.values(report.perLevel).reduce((sum, count) => sum + count, 0),
    ).toBe(report.patterns);
  });
});
