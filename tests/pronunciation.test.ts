import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import {
  pronunciationContrasts,
  pronunciationEntries,
  pronunciationExamples,
  pronunciationTopics,
} from "@/db/schema";
import {
  PRONUNCIATION_TOPICS,
  type PronunciationEntryDef,
} from "@/pronunciation/curriculum";
import {
  buildPronunciationReport,
  extractExplanation,
  importPronunciation,
  searchPronunciation,
  verifyIpa,
} from "@/pronunciation/import";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");

const allEntries = (): PronunciationEntryDef[] =>
  PRONUNCIATION_TOPICS.flatMap((topic) => topic.entries);

describe("pronunciation curriculum", () => {
  it("covers every required letter combination", () => {
    const symbols = allEntries().map((entry) => entry.slug);
    for (const combination of [
      "ch", "sch", "sp", "st", "ei", "ie", "eu", "äe", "au", "ng",
      "nk", "pf", "qu", "ck", "tz",
    ]) {
      const slug = combination === "äe" ? "comb-aeu" : `comb-${combination}`;
      expect(symbols).toContain(slug);
    }
  });

  it("covers A–Z plus Ä, Ö, Ü and ß", () => {
    const letters = PRONUNCIATION_TOPICS.find((topic) => topic.slug === "letters-az")!;
    expect(letters.entries).toHaveLength(26);
    expect(new Set(letters.entries.map((entry) => entry.symbol)).size).toBe(26);

    const specials = PRONUNCIATION_TOPICS.find(
      (topic) => topic.slug === "letters-umlauts-eszett",
    )!;
    expect(specials.entries.map((entry) => entry.symbol)).toEqual(["Ä", "Ö", "Ü", "ß"]);
  });

  it("covers the required pronunciation distinctions", () => {
    const slugs = allEntries().map((entry) => entry.slug);
    for (const required of [
      "dist-ch-lauts",
      "dist-vowels-length",
      "dist-umlaut",
      "dist-voicing",
      "dist-final-devoicing",
      "dist-r",
      "dist-stress",
      "dist-syllables",
    ]) {
      expect(slugs).toContain(required);
    }
  });

  it("organises content progressively across CEFR levels", () => {
    const levels = new Set(PRONUNCIATION_TOPICS.map((topic) => topic.level));
    expect(levels.has("A1")).toBe(true);
    expect(levels.has("B1")).toBe(true);
    expect(levels.has("C1")).toBe(true);

    const categories = new Set(PRONUNCIATION_TOPICS.map((topic) => topic.category));
    expect(categories).toEqual(
      new Set(["letters", "combinations", "distinctions", "difficulties"]),
    );
  });

  it("has unique slugs and valid difficulty/level values", () => {
    const entries = allEntries();
    expect(new Set(entries.map((entry) => entry.slug)).size).toBe(entries.length);
    for (const entry of entries) {
      expect(entry.difficulty).toBeGreaterThanOrEqual(1);
      expect(entry.difficulty).toBeLessThanOrEqual(5);
      expect(["A1", "A2", "B1", "B2", "C1", "C2"]).toContain(entry.cefr);
      expect(entry.keywords.length).toBeGreaterThan(0);
      expect(entry.symbol.length).toBeGreaterThan(0);
    }
  });

  it("declares contrasts and related lessons without inventing targets", () => {
    const withContrast = allEntries().filter((entry) => entry.contrastWith);
    expect(withContrast.length).toBeGreaterThan(0);
    const slugs = new Set(allEntries().map((entry) => entry.slug));
    for (const entry of withContrast) {
      expect(slugs.has(entry.contrastWith!)).toBe(true);
      expect(entry.contrastNote).toBeTruthy();
    }
  });
});

describe("reference verification", () => {
  it("accepts an IPA symbol present in the reference text", () => {
    expect(verifyIpa("ç", "The ich-laut is written ç.")).toBe(true);
    expect(verifyIpa("/ʃ/", "a sch sound ʃ here")).toBe(true);
  });

  it("rejects an IPA symbol the reference does not contain", () => {
    expect(verifyIpa("q͡x", "nothing relevant here")).toBe(false);
    expect(verifyIpa(undefined, "text")).toBe(false);
    expect(verifyIpa("", "text")).toBe(false);
  });

  it("extracts a sourced sentence and strips wiki markup", () => {
    const reference =
      "'''German''' has a sound. The [[ich-laut]] is a palatal fricative used after front vowels in German words. Final devoicing applies.";
    const explanation = extractExplanation(["ich-laut"], reference);
    expect(explanation).toContain("palatal fricative");
    expect(explanation).not.toContain("[[");
    expect(explanation).not.toContain("'''");
    expect(extractExplanation(["nothing-matches-here"], reference)).toBeNull();
    expect(extractExplanation(["stress"], "")).toBeNull();
  });

  it("never returns a sentence that is too short or too long", () => {
    const reference = "Short. This sentence is long enough to be considered a real explanation of German phonetics.";
    const explanation = extractExplanation(["german"], reference);
    expect(explanation).not.toBe("Short.");
  });
});

describe("pronunciation import, search and persistence", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    // Examples and audio are taken from the imported dictionary, so it must
    // exist first (real records, not fixtures written for this test).
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    await importPronunciation();
  });
  afterEach(() => testDb.cleanup());

  it("imports the curriculum with topics and entries", async () => {
    const topics = getDb().select().from(pronunciationTopics).all();
    const entries = getDb().select().from(pronunciationEntries).all();

    expect(topics).toHaveLength(PRONUNCIATION_TOPICS.length);
    expect(entries).toHaveLength(allEntries().length);
    expect(new Set(topics.map((topic) => topic.slug)).size).toBe(topics.length);
    for (const topic of topics) {
      expect(["A1", "A2", "B1", "B2", "C1", "C2"]).toContain(topic.level);
      expect(topic.category.length).toBeGreaterThan(0);
    }
  });

  it("records licence and attribution for both sources", () => {
    const sources = getDb().all(
      sql`SELECT name, license, attribution FROM pronunciation_sources`,
    ) as Array<{ name: string; license: string; attribution: string }>;
    expect(sources.length).toBeGreaterThan(0);
    for (const source of sources) {
      expect(source.license.length).toBeGreaterThan(0);
      expect(source.attribution.length).toBeGreaterThan(0);
    }
    expect(sources.some((source) => source.license.includes("CC BY-SA"))).toBe(true);
  });

  it("stores IPA only when the reference verifies it", () => {
    const entries = getDb().select().from(pronunciationEntries).all();
    for (const entry of entries) {
      if (entry.ipa) expect(entry.verified).toBe(true);
      if (!entry.ipa) expect(entry.verified).toBe(false);
    }
    expect(entries.some((entry) => entry.ipa)).toBe(true);
  });

  it("leaves articulation empty rather than inventing anatomy", () => {
    const entries = getDb().select().from(pronunciationEntries).all();
    for (const entry of entries) {
      expect(entry.tongue).toBeNull();
      expect(entry.lips).toBeNull();
      expect(entry.jaw).toBeNull();
      expect(entry.teeth).toBeNull();
      expect(entry.airflow).toBeNull();
      expect(entry.voicing).toBeNull();
    }
    expect(entries.some((entry) => entry.phoneticExplanation)).toBe(true);
  });

  it("imports real example sentences and audio references", () => {
    const examples = getDb().select().from(pronunciationExamples).all();
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) {
      expect(example.german.trim().length).toBeGreaterThan(0);
      expect(example.sourceId).toBe("wiktionary-de-kaikki");
    }

    const audio = getDb().all(sql`SELECT url FROM pronunciation_audio`) as Array<{ url: string }>;
    expect(audio.length).toBeGreaterThan(0);
    for (const row of audio) expect(row.url).toMatch(/^https?:\/\//);
  });

  it("links pronunciation entries to imported vocabulary", () => {
    const links = getDb().all(
      sql`SELECT dictionary_entry_id FROM pronunciation_vocabulary`,
    ) as Array<{ dictionary_entry_id: string }>;
    expect(links.length).toBeGreaterThan(0);
    const dictionary = new Set(
      (getDb().all(sql`SELECT id FROM dictionary_entries`) as Array<{ id: string }>).map(
        (row) => row.id,
      ),
    );
    expect(dictionary.size).toBeGreaterThan(0);
    for (const link of links) expect(dictionary.has(link.dictionary_entry_id)).toBe(true);
  });

  it("stores pronunciation contrasts between entries", () => {
    const contrasts = getDb().select().from(pronunciationContrasts).all();
    expect(contrasts.length).toBeGreaterThan(0);
    for (const contrast of contrasts) {
      expect(contrast.entryId).not.toBe(contrast.targetEntryId);
      expect(contrast.label.length).toBeGreaterThan(0);
    }
  });

  it("searches by letter, IPA symbol, topic and CEFR level", () => {
    const byLetter = searchPronunciation({ query: "sch" });
    expect(byLetter.length).toBeGreaterThan(0);
    expect(
      byLetter.some(
        (item) => item.symbol.toLowerCase().includes("sch") || item.topicName.toLowerCase().includes("sch"),
      ),
    ).toBe(true);

    const byIpa = searchPronunciation({ query: "ç" });
    expect(byIpa.length).toBeGreaterThan(0);
    expect(byIpa.every((item) => (item.ipa ?? "").includes("ç") || item.symbol.includes("ç"))).toBe(true);

    const a1 = searchPronunciation({ cefr: "A1" });
    expect(a1.length).toBeGreaterThan(0);
    expect(a1.every((item) => item.cefr === "A1")).toBe(true);

    const combinations = searchPronunciation({ category: "combinations" });
    expect(combinations.length).toBeGreaterThan(0);
    expect(combinations.every((item) => item.category === "combinations")).toBe(true);

    const byKind = searchPronunciation({ kind: "distinction" });
    expect(byKind.length).toBeGreaterThan(0);

    expect(searchPronunciation({ query: "zzzqqq" })).toHaveLength(0);
  });

  it("is idempotent on re-import", () => {
    const before = getDb().select().from(pronunciationEntries).all().length;
    const result = expect;
    void result;
    return importPronunciation().then((again) => {
      expect(again.entries).toBe(0);
      expect(getDb().select().from(pronunciationEntries).all()).toHaveLength(before);
    });
  });

  it("persists across a restart", () => {
    const before = getDb().select().from(pronunciationEntries).all().length;
    reopenDatabase(testDb.filePath);
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(pronunciationEntries).all()).toHaveLength(before);
  });

  it("applies every migration and keeps existing data", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(16);

    const dictionaryCount = Number(
      (getDb().all(sql`SELECT count(*) n FROM dictionary_entries`) as Array<{ n: number }>)[0].n,
    );
    reopenDatabase(testDb.filePath);
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(
      Number(
        (getDb().all(sql`SELECT count(*) n FROM dictionary_entries`) as Array<{ n: number }>)[0].n,
      ),
    ).toBe(dictionaryCount);
  });

  it("produces a coverage report from actual rows", async () => {
    const report = buildPronunciationReport();
    expect(report.entries).toBe(allEntries().length);
    expect(report.topics).toBe(PRONUNCIATION_TOPICS.length);
    expect(report.verifiedIpa + report.missingIpa).toBe(report.entries);
    expect(report.missingArticulation).toBe(report.entries);
    expect(report.duplicates).toBe(0);
    expect(report.sources.length).toBeGreaterThan(0);
    for (const source of report.sources) expect(source.license.length).toBeGreaterThan(0);
    expect(
      report.byCategory.reduce((sum, item) => sum + item.entries, 0),
    ).toBe(report.entries);
    expect(
      report.byCefr.reduce((sum, item) => sum + item.entries, 0),
    ).toBe(report.entries);
  });
});
