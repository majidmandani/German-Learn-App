import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  dictionaryEntries,
  dictionaryExamples,
  dictionarySenses,
  dictionarySources,
  dictionaryTranslations,
} from "@/db/schema";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { DictionaryParseError, parseKaikkiEntry } from "@/dictionary/parseKaikki";
import {
  foldGerman,
  mapPos,
  normalizeHeadword,
  normalizeTranslation,
} from "@/dictionary/normalize";
import { buildDictionaryReport } from "@/dictionary/validate";
import { settingsRepo } from "@/data/repositories/settingsRepo";
import { vocabularyRepo } from "@/data/repositories/vocabularyRepo";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
const INVALID = path.join(process.cwd(), "tests/fixtures/kaikki-invalid.jsonl");

const entryCount = (): number =>
  Number(
    getDb().select({ n: sql<number>`count(*)` }).from(dictionaryEntries).all()[0].n,
  );

describe("German normalisation", () => {
  it("preserves umlauts and ß in the normalised form", () => {
    expect(normalizeHeadword("Straße")).toBe("straße");
    expect(normalizeHeadword("  WÖRTERBUCH ")).toBe("wörterbuch");
    expect(normalizeHeadword("Häuser")).toBe("häuser");
  });

  it("folds ß and umlauts so alternate spellings match", () => {
    expect(foldGerman("Straße")).toBe("strasse");
    expect(foldGerman("Strasse")).toBe("strasse");
    expect(foldGerman("Straße")).toBe(foldGerman("Strasse"));
    expect(foldGerman("größte")).toBe("groesste");
    expect(foldGerman("Übung")).toBe("uebung");
  });

  it("normalises English translations for case-insensitive lookup", () => {
    expect(normalizeTranslation("  The   House ")).toBe("the house");
  });

  it("maps source part-of-speech codes", () => {
    expect(mapPos("noun")).toBe("noun");
    expect(mapPos("adj")).toBe("adjective");
    expect(mapPos("name")).toBe("proper_noun");
    expect(mapPos("nope")).toBeNull();
  });
});

describe("kaikki record parsing", () => {
  const lines = fs
    .readFileSync(SAMPLE, "utf8")
    .split("\n")
    .filter(Boolean);
  const parsed = lines.map((line, index) => parseKaikkiEntry(line, index + 1));
  const byWord = (word: string) => {
    const found = parsed.find((entry) => entry.headword === word);
    if (!found) throw new Error(`fixture missing ${word}`);
    return found;
  };

  it("parses every fixture record", () => {
    expect(parsed).toHaveLength(10);
  });

  it("keeps the original German spelling", () => {
    expect(byWord("Straße").headword).toBe("Straße");
    expect(byWord("Straße").headwordNorm).toBe("straße");
    expect(byWord("Straße").headwordFolded).toBe("strasse");
    expect(byWord("Wörterbuch").headword).toBe("Wörterbuch");
  });

  it("maps noun grammar from the source", () => {
    const haus = byWord("Haus");
    expect(haus.partOfSpeech).toBe("noun");
    expect(haus.gender).toBe("n");
    expect(haus.article).toBe("das");
    expect(haus.plural).toBe("Häuser");
    expect(haus.genitive).toBe("Hauses");
    expect(haus.ipa).toBe("haʊ̯s");
  });

  it("maps verb grammar from the source", () => {
    const spielen = byWord("spielen");
    expect(spielen.partOfSpeech).toBe("verb");
    expect(spielen.auxiliaryVerb).toBe("haben");
    expect(spielen.pastParticiple).toBe("gespielt");
    expect(spielen.prateritum).toBe("spielte");
    expect(spielen.infinitive).toBe("spielen");
    expect(spielen.ipa).toBe("ˈʃpiːlən");
  });

  it("maps adjective comparison from the source", () => {
    const gross = byWord("groß");
    expect(gross.partOfSpeech).toBe("adjective");
    expect(gross.comparative).toBe("größer");
    expect(gross.superlative).toBe("am größten");
  });

  it("keeps multiple meanings with their English translations", () => {
    const haus = byWord("Haus");
    expect(haus.senses.length).toBeGreaterThanOrEqual(2);
    expect(haus.senses[0].definition).toBe("house, building");
    const translations = haus.senses.flatMap((sense) =>
      sense.translations.map((t) => t.text),
    );
    expect(translations).toContain("house");
    expect(translations).toContain("building");
  });

  it("keeps German example sentences with their English translation", () => {
    const example = byWord("spielen").senses[0].examples[0];
    expect(example.german).toContain("spielen");
    expect(example.english).toBeTruthy();
  });

  it("leaves unavailable fields empty instead of inventing them", () => {
    const haus = byWord("Haus");
    expect(haus.cefrLevel).toBeNull();
    expect(haus.stress).toBeNull();
    expect(haus.infinitive).toBeNull();
  });

  it("extracts word relationships", () => {
    const types = byWord("gehen").relationships.map((r) => r.relationType);
    expect(types).toContain("antonym");
    expect(types).toContain("family");
  });

  it("throws a typed error for malformed records", () => {
    expect(() => parseKaikkiEntry("{not json", 7)).toThrow(DictionaryParseError);
    expect(() =>
      parseKaikkiEntry(
        JSON.stringify({ word: "house", pos: "noun", lang_code: "en", senses: [] }),
        8,
      ),
    ).toThrow(DictionaryParseError);
  });
});

describe("dictionary import pipeline", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => testDb.cleanup());

  it("imports a representative dataset with grammar, senses, examples and relations", async () => {
    const report = await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });

    expect(report.status).toBe("completed");
    expect(report.inserted).toBe(10);
    expect(report.invalid).toBe(0);
    expect(report.senses).toBeGreaterThanOrEqual(10);
    expect(report.translations).toBeGreaterThan(10);
    expect(report.examples).toBeGreaterThan(5);
    expect(report.relationships).toBeGreaterThan(5);

    const db = getDb();
    const hausRows = db
      .select()
      .from(dictionaryEntries)
      .where(eq(dictionaryEntries.headword, "Haus"))
      .limit(1)
      .all();
    expect(hausRows).toHaveLength(1);
    const haus = hausRows[0];

    expect(haus.headword).toBe("Haus");
    expect(haus.headwordFolded).toBe("haus");
    expect(haus.article).toBe("das");
    expect(haus.plural).toBe("Häuser");
    expect(haus.genitive).toBe("Hauses");
    expect(haus.partOfSpeech).toBe("noun");

    const senses = db
      .select()
      .from(dictionarySenses)
      .where(eq(dictionarySenses.entryId, haus.id))
      .all();
    expect(senses.length).toBeGreaterThanOrEqual(2);
    expect(senses[0].definition).toContain("house");

    const translations = db.select().from(dictionaryTranslations).all();
    expect(translations.some((t) => t.text === "house")).toBe(true);

    const examples = db.select().from(dictionaryExamples).all();
    expect(examples.length).toBeGreaterThan(0);
    expect(
      examples.some((e) => /[äöüß]/.test(e.german)),
    ).toBe(true);
    expect(examples.every((e) => e.attribution === KAIKKI_DE.attribution)).toBe(true);
  });

  it("records source attribution and licence", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const sources = getDb().select().from(dictionarySources).all();
    expect(sources).toHaveLength(1);
    expect(sources[0].license).toContain("CC BY-SA");
    expect(sources[0].attribution).toContain("Wiktionary");
    expect(sources[0].url).toContain("kaikki.org");
  });

  it("detects duplicates on a second import instead of duplicating rows", async () => {
    const first = await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    expect(first.inserted).toBe(10);

    const second = await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    expect(second.inserted).toBe(0);
    expect(second.duplicates).toBe(10);
    expect(entryCount()).toBe(10);
  });

  it("reports invalid and non-German records without aborting", async () => {
    const report = await importDictionary({ source: KAIKKI_DE, filePath: INVALID });
    expect(report.inserted).toBe(1);
    expect(report.invalid).toBe(3);
    expect(report.status).toBe("completed");
  });

  it("resumes an interrupted import without duplicating rows", async () => {
    const firstRun = await importDictionary({
      source: KAIKKI_DE,
      filePath: SAMPLE,
      limit: 4,
    });
    expect(firstRun.inserted).toBe(4);

    const resumed = await importDictionary({
      source: KAIKKI_DE,
      filePath: SAMPLE,
      resume: true,
    });
    expect(resumed.linesSkippedByResume).toBe(4);
    expect(resumed.inserted).toBe(6);
    expect(entryCount()).toBe(10);
  });

  it("stops when cancellation is requested", async () => {
    let seen = 0;
    const report = await importDictionary({
      source: KAIKKI_DE,
      filePath: SAMPLE,
      batchSize: 2,
      shouldCancel: () => ++seen > 6,
    });
    expect(report.status).toBe("cancelled");
    expect(report.inserted).toBeGreaterThan(0);
    expect(report.inserted).toBeLessThan(10);
    expect(report.processed).toBeLessThan(10);
  });

  it("does not overwrite existing user data", async () => {
    await settingsRepo.set("learning.level", "B1");
    const word = await vocabularyRepo.create({
      german: "Haus",
      meanings: [{ english: "house" }],
    });

    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });

    expect(await settingsRepo.get("learning.level")).toBe("B1");
    const kept = await vocabularyRepo.getById(word.id);
    expect(kept).not.toBeNull();
    expect(kept?.meanings).toHaveLength(1);
  });

  it("imports within a reasonable time budget", async () => {
    const startedAt = Date.now();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE, batchSize: 5 });
    expect(Date.now() - startedAt).toBeLessThan(5000);
  });

  it("produces a quality report based on actual rows", async () => {
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
    const report = buildDictionaryReport();

    expect(report.totalEntries).toBe(10);
    expect(report.uniqueHeadwords).toBeGreaterThan(0);
    expect(report.totalTranslations).toBeGreaterThan(0);
    expect(report.totalSenses).toBeGreaterThan(0);
    expect(report.entriesWithGrammar).toBeGreaterThan(0);
    expect(report.entriesWithIpa).toBeGreaterThan(0);
    expect(report.entriesWithoutSenses).toBe(0);
    expect(report.entriesMissingHeadwordNorm).toBe(0);
    expect(report.invalidRecordsReportedByRuns).toBe(0);
    expect(report.bySource).toHaveLength(1);
    expect(report.bySource[0].sourceId).toBe(KAIKKI_DE.id);
    expect(report.byPartOfSpeech.length).toBeGreaterThan(1);
    expect(report.runs.length).toBeGreaterThan(0);
  });
});
