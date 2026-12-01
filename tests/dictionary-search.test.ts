import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { normalizeSearchQuery, searchDictionary, suggestDictionary } from "@/dictionary/search";
import {
  MAX_RECENT_SEARCHES,
  RECENT_SEARCHES_KEY,
  addRecentSearch,
  clearRecentSearches,
  normalizeHistoryQuery,
  readRecentSearches,
  removeRecentSearch,
  writeRecentSearches,
  type RecentSearch,
} from "@/dictionary/searchHistory";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");
const SOURCE_GZ = path.join(process.cwd(), "data/sources/kaikki-de.jsonl.gz");

const seed = async () => {
  const report = await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  expect(report.inserted).toBe(10);
};

describe("search normalisation", () => {
  it("trims, collapses whitespace and lowercases", () => {
    expect(normalizeSearchQuery("   Haus   ").normalized).toBe("haus");
    expect(normalizeSearchQuery("einen  Termin   vereinbaren").normalized).toBe(
      "einen termin vereinbaren",
    );
  });

  it("strips edge punctuation but keeps internal characters", () => {
    expect(normalizeSearchQuery('"Haus,"').normalized).toBe("Haus".toLowerCase());
    expect(normalizeSearchQuery("Haus!").normalized).toBe("haus");
    expect(normalizeSearchQuery("Haus-Tür").normalized).toBe("haus-tür");
  });

  it("preserves the original spelling for display", () => {
    expect(normalizeSearchQuery("  Straße ").original).toBe("Straße");
  });

  it("folds ß and umlauts for matching", () => {
    expect(normalizeSearchQuery("Straße").folded).toBe("strasse");
    expect(normalizeSearchQuery("STRASSE").folded).toBe("strasse");
  });
});

describe("German → English search", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  it("finds an exact headword first", () => {
    const response = searchDictionary({ query: "Haus" });
    expect(response.results.length).toBeGreaterThan(0);
    expect(response.results[0].headword).toBe("Haus");
    expect(response.results[0].matchedVia).toBe("headword");
    expect(response.results[0].rank).toBe(1);
  });

  it("is case-insensitive", () => {
    expect(searchDictionary({ query: "haus" }).results[0].headword).toBe("Haus");
    expect(searchDictionary({ query: "HAUS" }).results[0].headword).toBe("Haus");
  });

  it("returns every meaning and every translation", () => {
    const result = searchDictionary({ query: "Haus" }).results[0];
    expect(result.senses.length).toBeGreaterThanOrEqual(2);
    const translations = result.senses.flatMap((sense) => sense.translations);
    expect(translations).toContain("house");
    expect(translations).toContain("building");
    expect(translations.length).toBeGreaterThanOrEqual(2);
  });

  it("returns grammatical information when available", () => {
    const result = searchDictionary({ query: "Haus" }).results[0];
    expect(result.article).toBe("das");
    expect(result.plural).toBe("Häuser");
    expect(result.genitive).toBe("Hauses");
    expect(result.ipa).toBe("haʊ̯s");
  });

  it("matches partial words", () => {
    const response = searchDictionary({ query: "lauf" });
    expect(response.results.some((r) => r.headword === "laufen")).toBe(true);
  });

  it("matches compound headwords by prefix", () => {
    const response = searchDictionary({ query: "wörter" });
    expect(response.results.some((r) => r.headword === "Wörterbuch")).toBe(true);
  });

  it("finds Straße when searching Strasse and vice versa", () => {
    const folded = searchDictionary({ query: "Strasse" });
    expect(folded.results.some((r) => r.headword === "Straße")).toBe(true);

    const canonical = searchDictionary({ query: "Straße" });
    expect(canonical.results.some((r) => r.headword === "Straße")).toBe(true);
    expect(canonical.results[0].headword).toBe("Straße");
  });

  it("handles umlauts in the query", () => {
    const response = searchDictionary({ query: "schön" });
    expect(response.results.some((r) => r.headword === "schön")).toBe(true);
  });
});

describe("English → German search", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  it("finds German equivalents for an English word", () => {
    const response = searchDictionary({ query: "house" });
    expect(response.results.length).toBeGreaterThan(0);
    expect(response.results[0].headword).toBe("Haus");
    expect(response.results[0].matchedVia).toBe("translation");
  });

  it("returns several translations rather than picking one", () => {
    const response = searchDictionary({ query: "play" });
    const spielen = response.results.find((r) => r.headword === "spielen");
    expect(spielen).toBeDefined();
    const translations = spielen!.senses.flatMap((sense) => sense.translations);
    expect(translations.length).toBeGreaterThan(1);
    expect(translations).toContain("play");
  });

  it("is case-insensitive for English queries", () => {
    expect(searchDictionary({ query: "House" }).results[0].headword).toBe("Haus");
    expect(searchDictionary({ query: "HOUSE" }).results[0].headword).toBe("Haus");
  });

  it("keeps part of speech, meaning and example on the result", () => {
    const result = searchDictionary({ query: "house" }).results[0];
    expect(result.partOfSpeech).toBe("noun");
    expect(result.senses[0].definition).toBeTruthy();
    expect(result.senses[0].examples.length).toBeGreaterThan(0);
    expect(result.senses[0].examples[0].english).toBeTruthy();
  });
});

describe("inflected forms", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  const inflectionCases: Array<[string, string]> = [
    ["Häuser", "Haus"],
    ["ging", "gehen"],
    ["gegangen", "gehen"],
    ["schöner", "schön"],
    ["größte", "groß"],
  ];

  for (const [inflected, base] of inflectionCases) {
    it(`resolves ${inflected} → ${base}`, () => {
      const response = searchDictionary({ query: inflected });
      const match = response.results.find((r) => r.headword === base);
      expect(match, `no result for ${inflected}`).toBeDefined();
      expect(match!.matchedVia).toBe("inflection");
      expect(match!.matchedForm).toBe(inflected);
    });
  }

  it("reports the searched form alongside the base headword", () => {
    const response = searchDictionary({ query: "Häuser" });
    expect(response.searchedForm).toBe("Häuser");
    expect(response.results[0].headword).toBe("Haus");
    expect(response.results[0].matchedForm).toBe("Häuser");
  });

  it("does not invent a base form for an unknown spelling", () => {
    const response = searchDictionary({ query: "Häuserx" });
    expect(response.results).toHaveLength(0);
  });
});

describe("search ranking", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  it("ranks an exact headword above prefix matches", () => {
    const response = searchDictionary({ query: "gehen" });
    const exact = response.results.find((r) => r.matchedVia === "headword");
    const prefix = response.results.find((r) => r.matchedVia === "prefix");
    expect(exact).toBeDefined();
    if (prefix) expect(exact!.rank).toBeLessThan(prefix.rank);
    expect(response.results[0].rank).toBe(1);
  });

  it("ranks exact English translation matches below German headwords", () => {
    const response = searchDictionary({ query: "house" });
    expect(response.results[0].matchedVia).toBe("translation");
    expect(response.results[0].rank).toBe(3);
  });

  it("keeps result pages bounded", () => {
    const response = searchDictionary({ query: "e", limit: 1000 });
    expect(response.results.length).toBeLessThanOrEqual(100);
  });

  it("returns nothing for a query that matches no entry", () => {
    const response = searchDictionary({ query: "qzxjvkw" });
    expect(response.results).toHaveLength(0);
    expect(response.hasMore).toBe(false);
  });

  it("returns nothing for an empty or whitespace query", () => {
    expect(searchDictionary({ query: "" }).results).toHaveLength(0);
    expect(searchDictionary({ query: "   " }).results).toHaveLength(0);
    expect(searchDictionary({ query: "" }).normalized).toBe("");
  });
});

describe("pagination", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  it("slices results by offset without duplicating rows", () => {
    const first = searchDictionary({ query: "e", limit: 3, offset: 0 });
    const second = searchDictionary({ query: "e", limit: 3, offset: 3 });
    const firstIds = new Set(first.results.map((r) => r.entryId));
    for (const row of second.results) expect(firstIds.has(row.entryId)).toBe(false);
  });

  it("reports hasMore correctly", () => {
    const page = searchDictionary({ query: "e", limit: 3, offset: 0 });
    expect(page.hasMore).toBe(true);
    const tail = searchDictionary({ query: "e", limit: 3, offset: 50 });
    expect(tail.results).toHaveLength(0);
    expect(tail.hasMore).toBe(false);
  });
});

describe("autocomplete", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await seed();
  });
  afterEach(() => testDb.cleanup());

  it("suggests German headwords by prefix", () => {
    const suggestions = suggestDictionary("geh");
    expect(suggestions.some((s) => s.type === "de" && s.text === "gehen")).toBe(true);
    expect(suggestions[0].text).toBe("gehen"); // exact prefix first
  });

  it("folds umlauts so an uppercase umlaut prefix still matches", () => {
    // "WÖR" folds to "woer", which must match the canonical "Wörterbuch".
    const suggestions = suggestDictionary("WÖR");
    expect(suggestions.some((s) => s.type === "de" && s.text === "Wörterbuch")).toBe(true);
  });

  it("suggests English translation terms", () => {
    const suggestions = suggestDictionary("hous");
    expect(suggestions.some((s) => s.type === "en" && s.text.toLowerCase() === "house")).toBe(true);
  });

  it("returns nothing for a short or empty query", () => {
    expect(suggestDictionary("")).toHaveLength(0);
    expect(suggestDictionary("h")).toHaveLength(0);
  });

  it("caps the number of suggestions", () => {
    expect(suggestDictionary("e", 5).length).toBeLessThanOrEqual(5);
  });
});

describe("search history", () => {
  it("trims and collapses whitespace", () => {
    expect(normalizeHistoryQuery("  zwei   wörter ")).toBe("zwei wörter");
  });

  it("ignores consecutive duplicate searches", () => {
    const first = addRecentSearch([], "Haus");
    const second = addRecentSearch(first, "Haus");
    expect(second).toHaveLength(1);
    expect(second).toEqual(first);
  });

  it("ignores case-only differences between consecutive searches", () => {
    const list = addRecentSearch([], "Haus");
    expect(addRecentSearch(list, "haus")).toHaveLength(1);
  });

  it("moves an older duplicate to the front instead of repeating it", () => {
    let list = addRecentSearch([], "Haus");
    list = addRecentSearch(list, "gehen");
    list = addRecentSearch(list, "haus");
    expect(list.map((item) => item.query)).toEqual(["haus", "gehen"]);
  });

  it("caps the history length", () => {
    let list: RecentSearch[] = [];
    for (let i = 0; i < MAX_RECENT_SEARCHES + 5; i += 1) {
      list = addRecentSearch(list, `wort-${i}`);
    }
    expect(list).toHaveLength(MAX_RECENT_SEARCHES);
  });

  it("ignores empty queries", () => {
    expect(addRecentSearch([], "   ")).toHaveLength(0);
  });

  it("removes a single entry and clears everything", () => {
    let list = addRecentSearch([], "Haus");
    list = addRecentSearch(list, "gehen");
    expect(removeRecentSearch(list, "Haus").map((i) => i.query)).toEqual(["gehen"]);
    expect(clearRecentSearches()).toHaveLength(0);
  });

  it("persists through storage and tolerates corrupted data", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
    };

    const list = addRecentSearch([], "Straße");
    writeRecentSearches(storage, list);
    expect(readRecentSearches(storage)).toEqual(list);

    store.set(RECENT_SEARCHES_KEY, "{not json");
    expect(readRecentSearches(storage)).toEqual([]);
    store.set(RECENT_SEARCHES_KEY, JSON.stringify([{ query: 1 }]));
    expect(readRecentSearches(storage)).toEqual([]);
    expect(readRecentSearches({ getItem: () => null })).toEqual([]);
  });
});

describe("performance on real imported records", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    if (!fs.existsSync(SOURCE_GZ)) return;
    await importDictionary({
      source: KAIKKI_DE,
      filePath: SOURCE_GZ,
      limit: 3000,
      batchSize: 250,
    });
  }, 60_000);

  afterEach(() => testDb.cleanup());

  const measure = (query: string, runs = 12): number => {
    searchDictionary({ query }); // warm-up
    const samples: number[] = [];
    for (let i = 0; i < runs; i += 1) {
      const started = performance.now();
      searchDictionary({ query });
      samples.push(performance.now() - started);
    }
    samples.sort((a, b) => a - b);
    return samples[Math.floor(samples.length * 0.9)];
  };

  it(
    "answers exact, prefix, contains and English queries quickly",
    () => {
      if (!fs.existsSync(SOURCE_GZ)) return; // dataset not downloaded in this environment
      const p95Exact = measure("Haus");
      const p95Prefix = measure("geh");
      const p95Contains = measure("sammlung");
      const p95English = measure("house");

      expect(p95Exact).toBeLessThan(120);
      expect(p95Prefix).toBeLessThan(150);
      expect(p95Contains).toBeLessThan(250);
      expect(p95English).toBeLessThan(250);
    },
    90_000,
  );
});
