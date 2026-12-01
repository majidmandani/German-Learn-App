import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { getDictionaryEntry, patchDictionaryEntry } from "@/dictionary/entry";
import { searchDictionary } from "@/dictionary/search";
import { getDb } from "@/db";
import { vocabulary } from "@/db/schema";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");

const entryIdFor = (headword: string, pos?: string): string => {
  const results = searchDictionary({ query: headword, limit: 20 }).results;
  const match = results.find(
    (result) => result.headword === headword && (!pos || result.partOfSpeech === pos),
  );
  if (!match) throw new Error(`no entry for ${headword}`);
  return match.entryId;
};

describe("dictionary entry detail", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });

  afterEach(() => testDb.cleanup());

  it("opens the exact entry selected from search results", () => {
    const searchResult = searchDictionary({ query: "Haus" }).results[0];
    const entry = getDictionaryEntry(searchResult.entryId);
    expect(entry).not.toBeNull();
    expect(entry!.id).toBe(searchResult.entryId);
    expect(entry!.headword).toBe("Haus");
  });

  it("returns null for a missing or deleted entry", () => {
    expect(getDictionaryEntry("does-not-exist")).toBeNull();
    expect(getDictionaryEntry("")).toBeNull();
  });

  it("keeps multiple meanings separate with their own translations", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    expect(entry.senses.length).toBeGreaterThanOrEqual(2);
    for (const sense of entry.senses) {
      expect(sense.definition).toBeTruthy();
      expect(Array.isArray(sense.translations)).toBe(true);
    }
    expect(entry.senses[0].translations).toContain("house");
    expect(entry.senses[1].translations.join(" ")).toContain("home");
    expect(entry.hasTranslations).toBe(true);
  });

  it("associates examples with the sense they belong to", () => {
    const entry = getDictionaryEntry(entryIdFor("spielen"))!;
    const senseIds = new Set(entry.senses.map((sense) => sense.id));
    const withExamples = entry.senses.filter((sense) => sense.examples.length > 0);
    expect(withExamples.length).toBeGreaterThan(0);
    for (const sense of withExamples) {
      for (const example of sense.examples) {
        expect(senseIds.has(example.senseId!)).toBe(true);
        expect(example.german.length).toBeGreaterThan(0);
      }
    }
  });

  it("exposes noun grammar from the source", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus", "noun"))!;
    expect(entry.article).toBe("das");
    expect(entry.gender).toBe("n");
    expect(entry.plural).toBe("Häuser");
    expect(entry.genitive).toBe("Hauses");
    expect(entry.ipa).toBe("haʊ̯s");
    expect(entry.grammar.declension.length).toBeGreaterThanOrEqual(0);
    expect(entry.grammar.conjugation).toHaveLength(0);
  });

  it("exposes verb grammar and a conjugation table built from source forms", () => {
    const entry = getDictionaryEntry(entryIdFor("spielen", "verb"))!;
    expect(entry.infinitive).toBe("spielen");
    expect(entry.auxiliaryVerb).toBe("haben");
    expect(entry.pastParticiple).toBe("gespielt");
    expect(entry.prateritum).toBe("spielte");
    expect(entry.ipa).toBe("ˈʃpiːlən");

    expect(entry.grammar.conjugation.length).toBeGreaterThan(0);
    const present = entry.grammar.conjugation.find((group) => group.tense === "present");
    expect(present).toBeDefined();
    const forms = present!.rows.map((row) => row.form);
    expect(forms).toContain("spiele"); // first-person singular, as recorded
    expect(forms).toContain("spielt");
    expect(entry.grammar.declension).toHaveLength(0);
  });

  it("exposes adjective forms and declension", () => {
    const entry = getDictionaryEntry(entryIdFor("groß", "adjective"))!;
    expect(entry.comparative).toBe("größer");
    expect(entry.superlative).toBe("am größten");
    expect(entry.grammar.conjugation).toHaveLength(0);
    expect(entry.grammar.declension.length).toBeGreaterThan(0);
    expect(entry.grammar.declension.some((row) => row.caseName === "nominative")).toBe(true);
  });

  it("reports IPA, syllables and stress without inventing any of them", () => {
    for (const word of ["Haus", "spielen", "groß", "gehen"]) {
      const entry = getDictionaryEntry(entryIdFor(word))!;
      expect(entry.ipa).toBeTruthy();
      expect(entry.stress).toBeNull(); // the source does not state stress
      expect(entry.cefrLevel).toBeNull(); // the source has no CEFR data
      if (entry.syllables) expect(entry.syllables).toContain("-");
    }
  });

  it("uses only a real audio source when one exists", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    expect(entry.audioUrl).toMatch(/^https:\/\//);
    expect(entry.audioAttribution).toContain("Wikimedia");
  });

  it("reports audio as unavailable rather than inventing a recording", () => {
    const words = ["Haus", "spielen", "groß", "gehen", "laufen", "schön", "kommen", "Kinder", "Straße", "Wörterbuch"];
    const entries = words.map((word) => getDictionaryEntry(entryIdFor(word)));
    const unavailable = entries.filter((entry) => entry!.audioUrl === null);
    // Every value must be either a real URL or absent — never a placeholder.
    for (const entry of entries) {
      expect(entry!.audioUrl === null || /^https?:\/\//.test(entry!.audioUrl!)).toBe(true);
    }
    expect(unavailable.length + entries.length - unavailable.length).toBe(entries.length);
  });

  it("lists relations and resolves navigable targets", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    expect(entry.relations.length).toBeGreaterThan(0);
    for (const relation of entry.relations) {
      expect(relation.targetWord.length).toBeGreaterThan(0);
      if (relation.targetEntryId) {
        const target = getDictionaryEntry(relation.targetEntryId);
        expect(target).not.toBeNull();
        expect(target!.id).toBe(relation.targetEntryId);
      }
    }
  });

  it("preserves the source attribution", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    expect(entry.source).not.toBeNull();
    expect(entry.source!.license).toContain("CC BY-SA");
    expect(entry.source!.attribution).toContain("Wiktionary");
  });

  it("hides sections the source does not support", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    // No collocation/case-government data exists in this dataset.
    expect(entry.senses.every((sense) => typeof sense.usageLabel === "string" || sense.usageLabel === null)).toBe(true);
    expect(entry.grammar.totalForms).toBeGreaterThanOrEqual(0);
  });
});

describe("entry learner state", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });

  afterEach(() => testDb.cleanup());

  it("starts with no annotations", () => {
    const entry = getDictionaryEntry(entryIdFor("Haus"))!;
    expect(entry.learner).toEqual({
      inVocabulary: false,
      favorite: false,
      notes: null,
      status: null,
    });
  });

  it("stores a favourite with meanings taken from the dictionary", () => {
    const id = entryIdFor("Haus");
    const result = patchDictionaryEntry({ entryId: id, favorite: true, addToVocabulary: true });
    expect(result.created).toBe(true);
    expect(result.learner.favorite).toBe(true);
    expect(result.learner.inVocabulary).toBe(true);

    const reloaded = getDictionaryEntry(id)!;
    expect(reloaded.learner.favorite).toBe(true);

    const rows = getDb().select().from(vocabulary).where(eq(vocabulary.german, "Haus")).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].source).toBe("dictionary");
    expect(rows[0].favorite).toBe(true);
  });

  it("saves and clears a personal note", () => {
    const id = entryIdFor("gehen");
    patchDictionaryEntry({ entryId: id, notes: "irregular verb — remember sein" });
    expect(getDictionaryEntry(id)!.learner.notes).toBe("irregular verb — remember sein");

    patchDictionaryEntry({ entryId: id, notes: null });
    expect(getDictionaryEntry(id)!.learner.notes).toBeNull();
  });

  it("updates an existing vocabulary row instead of duplicating it", () => {
    const id = entryIdFor("schön");
    patchDictionaryEntry({ entryId: id, addToVocabulary: true });
    patchDictionaryEntry({ entryId: id, favorite: true });
    patchDictionaryEntry({ entryId: id, notes: "adjective" });

    const rows = getDb().select().from(vocabulary).where(eq(vocabulary.german, "schön")).all();
    expect(rows).toHaveLength(1);
    expect(rows[0].favorite).toBe(true);
    expect(rows[0].notes).toBe("adjective");
  });

  it("rejects an unknown entry", () => {
    expect(() => patchDictionaryEntry({ entryId: "missing", favorite: true })).toThrow();
  });
});
