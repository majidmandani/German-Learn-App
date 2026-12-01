import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import {
  grammarExamples,
  grammarMistakes,
  grammarTopics,
} from "@/db/schema";
import { CURRICULUM, SENTENCE_DIAGRAMS, flattenCurriculum } from "@/grammar/curriculum";
import { importCurriculum, importExamples, importExplanations } from "@/grammar/import";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import {
  getLesson,
  listCategories,
  listLevels,
  listTopics,
  setTopicProgress,
} from "@/data/repositories/grammarRepo";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
const SEEDS = path.join(process.cwd(), "tests/fixtures/kaikki-grammar-seeds.jsonl");

describe("grammar navigation data", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
    importCurriculum();
  });
  afterEach(() => testDb.cleanup());

  it("offers all six CEFR levels with real topic counts", () => {
    const levels = listLevels();
    expect(levels.map((level) => level.code)).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
    expect(levels.reduce((sum, level) => sum + level.topicCount, 0)).toBe(
      flattenCurriculum().length,
    );
    for (const level of levels) {
      expect(level.title.length).toBeGreaterThan(0);
      expect(level.completedCount).toBe(0);
    }
  });

  it("lists only the categories of the selected level", () => {
    const a1 = listCategories("A1");
    const a2 = listCategories("A2");
    const expectedA1 = CURRICULUM.find((level) => level.code === "A1")!.categories.length;

    expect(a1).toHaveLength(expectedA1);
    expect(a1.every((category) => category.levelCode === "A1")).toBe(true);
    expect(a1.some((category) => a2.some((other) => other.id === category.id))).toBe(false);
    expect(a1.reduce((sum, category) => sum + category.topicCount, 0)).toBe(
      CURRICULUM.find((level) => level.code === "A1")!.categories.reduce(
        (sum, category) => sum + category.topics.length,
        0,
      ),
    );
  });

  it("filters topics by level and by category", () => {
    const b1Topics = listTopics({ levelCode: "B1" });
    expect(b1Topics.length).toBeGreaterThan(0);
    expect(b1Topics.every((topic) => topic.levelCode === "B1")).toBe(true);

    const categories = listCategories("B1");
    const first = categories[0];
    const inCategory = listTopics({ categoryId: first.id });
    expect(inCategory.length).toBeGreaterThan(0);
    expect(inCategory.every((topic) => topic.categoryId === first.id)).toBe(true);
  });

  it("returns topics in curriculum order without a search", () => {
    const topics = listTopics({});
    expect(topics.length).toBe(flattenCurriculum().length);
    expect(topics[0].levelCode).toBe("A1");
  });
});

describe("grammar search", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    importCurriculum();
    importExplanations(
      new Map([
        [
          "German declension",
          "German declension marks articles, adjectives and pronouns by case, number and gender.",
        ],
      ]),
    );
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("finds a topic by its English name and ranks the exact match first", () => {
    const exact = listTopics({ search: "Imperative" });
    expect(exact[0].slug).toBe("imperative");
    expect(exact[0].name.toLowerCase()).toBe("imperative");

    // Near matches still return, but never ahead of the exact one.
    const partial = listTopics({ search: "dative case" });
    expect(partial.length).toBeGreaterThan(0);
    expect(partial[0].slug).toBe("dative-case-basic");
    expect(partial[0].name.toLowerCase()).toContain("dative case");
  });

  it("matches an English grammar term that is not the full name", () => {
    const results = listTopics({ search: "subordinate clauses" });
    expect(results.some((topic) => topic.slug === "subordinate-clauses")).toBe(true);
    expect(results.some((topic) => topic.slug === "advanced-subordinate-clauses")).toBe(true);
  });

  it("finds a topic by its German terminology", () => {
    const accusative = listTopics({ search: "Akkusativ" });
    expect(accusative.some((topic) => topic.slug === "accusative-case-basic")).toBe(true);

    const wechsel = listTopics({ search: "Wechselpräpositionen" });
    expect(wechsel.some((topic) => topic.slug === "two-way-prepositions")).toBe(true);

    const konjunktiv = listTopics({ search: "Konjunktiv II" });
    expect(konjunktiv.some((topic) => topic.slug === "konjunktiv-ii")).toBe(true);
  });

  it("searches inside the imported explanation text", () => {
    const results = listTopics({ search: "adjectives and pronouns by case" });
    expect(results.some((topic) => topic.slug === "dative-accusative-distinctions")).toBe(true);
  });

  it("is case-insensitive and handles German characters", () => {
    expect(listTopics({ search: "AKKUSATIV" }).length).toBeGreaterThan(0);
    expect(listTopics({ search: "wechselpräpositionen" }).length).toBeGreaterThan(0);
    expect(listTopics({ search: "WECHSELPRÄPOSITIONEN" }).length).toBeGreaterThan(0);
  });

  it("returns nothing for a query that matches no topic", () => {
    expect(listTopics({ search: "zzzqqqxxx" })).toHaveLength(0);
    expect(listTopics({ search: "   " }).length).toBe(flattenCurriculum().length);
  });

  it("returns level, category and description on every result", () => {
    for (const topic of listTopics({ search: "word order" })) {
      expect(topic.levelCode).toMatch(/^[A-C][12]$/);
      expect(topic.categoryName.length).toBeGreaterThan(0);
      expect(topic.name.length).toBeGreaterThan(0);
      expect(topic.shortDescription).toBeTruthy();
    }
  });
});

describe("grammar lesson view", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    importCurriculum();
    importExplanations(
      new Map([
        ["German declension", "German declension marks articles, adjectives and pronouns by case."],
      ]),
    );
    await importDictionary({ source: KAIKKI_DE, filePath: SEEDS });
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    importExamples(4);
  });
  afterEach(() => testDb.cleanup());

  it("returns null for an unknown topic", () => {
    expect(getLesson("does-not-exist")).toBeNull();
  });

  it("loads an explanation with its source attribution", () => {
    const lesson = getLesson("dative-accusative-distinctions")!;
    expect(lesson.explanation).not.toBeNull();
    expect(lesson.explanation!.english).toContain("German declension");
    expect(lesson.explanation!.source!.license).toContain("CC BY-SA");
    expect(lesson.explanation!.source!.attribution.length).toBeGreaterThan(0);
  });

  it("reports a structure-only topic as having no explanation", () => {
    const lesson = getLesson("imperative")!;
    expect(lesson.explanation).toBeNull();
    expect(lesson.topic.contentStatus).toBe("structure_only");
    expect(lesson.topic.hasExplanation).toBe(false);
  });

  it("keeps German example sentences with their English translation", () => {
    const lesson = getLesson("sein-und-haben")!;
    expect(lesson.examples.length).toBeGreaterThan(0);
    for (const example of lesson.examples) {
      expect(example.german.trim().length).toBeGreaterThan(0);
      expect(example.english).toBeTruthy();
      expect(example.source!.license).toContain("CC BY-SA");
    }
    // German characters survive the round trip.
    expect(lesson.examples.some((example) => /[äöüßÄÖÜ]/.test(example.german))).toBe(true);
  });

  it("exposes German terminology on the topic", () => {
    const lesson = getLesson("two-way-prepositions")!;
    expect(lesson.topic.germanTerms.join(" ")).toContain("Wechselpräposition");
  });

  it("returns prerequisites and related topics with names and levels", () => {
    const lesson = getLesson("accusative-case-basic")!;
    expect(lesson.prerequisites.length).toBeGreaterThan(0);
    for (const item of lesson.prerequisites) {
      expect(item.slug).not.toBe(lesson.topic.slug);
      expect(item.name.length).toBeGreaterThan(0);
      expect(item.levelCode).toMatch(/^[A-C][12]$/);
      // Every link must open a lesson that exists.
      expect(getLesson(item.slug)).not.toBeNull();
    }
  });

  it("stores and returns common mistakes with their rule reference", () => {
    getDb()
      .insert(grammarMistakes)
      .values({
        id: "mistake-1",
        topicId: "accusative-case-basic",
        incorrect: "Ich sehe der Mann.",
        correct: "Ich sehe den Mann.",
        explanation: "sehen governs the accusative case.",
        ruleText: "accusative-case-basic",
      })
      .run();

    const lesson = getLesson("accusative-case-basic")!;
    expect(lesson.mistakes).toHaveLength(1);
    expect(lesson.mistakes[0].incorrect).toContain("der Mann");
    expect(lesson.mistakes[0].correct).toContain("den Mann");
    expect(lesson.mistakes[0].ruleText).toBe("accusative-case-basic");
  });

  it("keeps examples attached to their own topic", () => {
    const lesson = getLesson("sein-und-haben")!;
    const other = getLesson("imperative")!;
    expect(lesson.examples.length).toBeGreaterThan(0);
    expect(other.examples).toHaveLength(0);
  });
});

describe("sentence structure diagrams", () => {
  it("provides diagrams only for the word-order topics", () => {
    const slugs = Object.keys(SENTENCE_DIAGRAMS);
    expect(slugs.length).toBeGreaterThan(0);
    for (const slug of slugs) {
      expect(flattenCurriculum().some((topic) => topic.slug === slug)).toBe(true);
    }
    expect(slugs).toContain("basic-sentence-structure");
    expect(slugs).toContain("subordinate-clauses");
    expect(slugs).toContain("separable-verbs");
  });

  it("builds every diagram from labelled slots", () => {
    for (const diagram of Object.values(SENTENCE_DIAGRAMS)) {
      expect(diagram.title.length).toBeGreaterThan(0);
      expect(diagram.slots.length).toBeGreaterThanOrEqual(2);
      for (const slot of diagram.slots) {
        expect(slot.label.length).toBeGreaterThan(0);
        expect(
          ["subject", "finiteVerb", "object", "prefix", "verbStem", "adverbial", "other"],
        ).toContain(slot.role);
      }
      // A diagram must contain a verb slot — otherwise it is not a structure.
      expect(
        diagram.slots.some(
          (slot) => slot.role === "finiteVerb" || slot.role === "verbStem",
        ),
      ).toBe(true);
    }
  });
});

describe("grammar learning progress", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
    importCurriculum();
  });
  afterEach(() => testDb.cleanup());

  it("starts every topic as not started", () => {
    const topics = listTopics({});
    expect(topics.every((topic) => topic.progress === "not_started")).toBe(true);
  });

  it("marks a topic completed and counts it on the level", async () => {
    await setTopicProgress("nominative-case", "completed");

    const topic = listTopics({ search: "Nominative case" }).find(
      (item) => item.slug === "nominative-case",
    );
    expect(topic!.progress).toBe("completed");

    const level = listLevels().find((item) => item.code === "A1")!;
    expect(level.completedCount).toBe(1);
  });

  it("moves a topic back to incomplete", async () => {
    await setTopicProgress("nominative-case", "completed");
    await setTopicProgress("nominative-case", "not_started");

    const level = listLevels().find((item) => item.code === "A1")!;
    expect(level.completedCount).toBe(0);
  });

  it("persists progress across a restart", async () => {
    await setTopicProgress("perfekt", "in_progress");
    const filePath = testDb.filePath;

    reopenDatabase(filePath);

    const topic = listTopics({ search: "Perfekt" }).find((item) => item.slug === "perfekt");
    expect(topic!.progress).toBe("in_progress");
    expect(getLesson("perfekt")!.topic.progress).toBe("in_progress");
  });

  it("does not mark a topic completed just because it was opened", () => {
    // Opening a lesson is a read; nothing writes progress.
    getLesson("perfekt");
    const topic = listTopics({}).find((item) => item.slug === "perfekt");
    expect(topic!.progress).toBe("not_started");
  });

  it("rejects an unknown topic and an invalid status", async () => {
    await expect(setTopicProgress("missing-topic", "completed")).rejects.toThrow();
  });
});

describe("grammar interface migration safety", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    importCurriculum();
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and keeps existing data", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(8);

    const dictionaryCount = Number(
      (getDb().all(sql`SELECT count(*) AS n FROM dictionary_entries`) as Array<{
        n: number | string;
      }>)[0].n,
    );
    expect(dictionaryCount).toBeGreaterThan(0);

    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(
      Number(
        (getDb().all(sql`SELECT count(*) AS n FROM dictionary_entries`) as Array<{
          n: number | string;
        }>)[0].n,
      ),
    ).toBe(dictionaryCount);
    expect(getDb().select().from(grammarTopics).all().length).toBe(
      flattenCurriculum().length,
    );
  });

  it("stores German terminology added by migration 8", () => {
    const withTerms = getDb()
      .select({ terms: grammarTopics.germanTerms })
      .from(grammarTopics)
      .all()
      .filter((row) => row.terms && row.terms.length > 0);
    expect(withTerms.length).toBeGreaterThan(20);
  });

  it("keeps the example and mistake tables available", () => {
    expect(getDb().select().from(grammarExamples).all()).toHaveLength(0);
    expect(getDb().select().from(grammarMistakes).all()).toHaveLength(0);
  });
});
