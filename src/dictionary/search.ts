import { inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  dictionaryEntries,
  dictionaryExamples,
  dictionaryForms,
  dictionarySenses,
  dictionaryTranslations,
} from "@/db/schema";
import { foldGerman, normalizeHeadword, normalizeTranslation } from "./normalize";

/**
 * Bidirectional dictionary search over the imported dataset.
 *
 * Two-tier execution keeps the common case fast on a large dictionary:
 *   tier A — exact and prefix matches only, all index-backed
 *   tier B — added only when tier A cannot fill the requested page, and it
 *            includes the leading-wildcard `contains` predicates
 *
 * Nothing is fabricated: ranking only re-orders rows the source actually
 * provides, and missing metadata (frequency, source reliability) is simply not
 * used rather than guessed.
 */

export const SEARCH_DEFAULT_LIMIT = 25;
export const SEARCH_MAX_LIMIT = 100;
export const SUGGEST_DEFAULT_LIMIT = 8;

export type {
  MatchKind,
  SearchResponse,
  SearchResult,
  SearchResultSense,
  Suggestion,
} from "./searchTypes";

import type {
  MatchKind,
  SearchResponse as SearchResponseDto,
  SearchResult as SearchResultDto,
  SearchResultSense as SearchResultSenseDto,
  Suggestion as SuggestionDto,
} from "./searchTypes";

type SearchResult = SearchResultDto;
type SearchResponse = SearchResponseDto;
type SearchResultSense = SearchResultSenseDto;
type Suggestion = SuggestionDto;

export interface SearchOptions {
  query: string;
  limit?: number;
  offset?: number;
}

/** `%`/`_` are LIKE wildcards — never let user input become one. */
function stripWildcards(value: string): string {
  return value.replace(/[%_\\]/g, " ").replace(/\s+/g, " ").trim();
}

export interface NormalizedQuery {
  original: string;
  /** lowercase + whitespace collapsed, punctuation trimmed at the edges */
  normalized: string;
  /** ß→ss, ä→ae … form used for German matching */
  folded: string;
}

/**
 * Whitespace, case and edge punctuation are normalised; umlauts, ß and internal
 * hyphens are preserved (folding happens separately so the canonical spelling
 * is never destroyed).
 */
export function normalizeSearchQuery(raw: string): NormalizedQuery {
  const original = raw.trim();
  const normalized = stripWildcards(
    original
      .replace(/[\u2018\u2019\u201c\u201d]/g, "'")
      .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ""),
  ).toLocaleLowerCase("de");
  return {
    original,
    normalized,
    folded: foldGerman(normalized),
  };
}

interface EntryRow {
  id: string;
  headword: string;
  article: string | null;
  partOfSpeech: string | null;
  gender: string | null;
  plural: string | null;
  genitive: string | null;
  infinitive: string | null;
  auxiliaryVerb: string | null;
  pastParticiple: string | null;
  prateritum: string | null;
  comparative: string | null;
  superlative: string | null;
  ipa: string | null;
  syllables: string | null;
  rank: number;
  matchedForm: string | null;
}

const RANK_TO_KIND: Record<number, MatchKind> = {
  1: "headword",
  2: "inflection",
  3: "translation",
  4: "prefix",
  5: "partial",
};

function fetchEntryRows(
  q: NormalizedQuery,
  limit: number,
  offset: number,
  /** 1 = exact/prefix, 2 = + contains, 3 = + contains over inflected forms. */
  includeContains: 1 | 2 | 3,
): EntryRow[] {
  const db = getDb();
  const folded = q.folded;
  const english = q.normalized;
  const prefix = `${folded}%`;
  const contains = `%${folded}%`;
  const enPrefix = `${english}%`;
  const enContains = `%${english}%`;

  /*
   * Candidate set built from index-driven branches (UNION ALL + GROUP BY), so
   * SQLite never has to evaluate a correlated subquery for every row of the
   * 60k-entry table — that was the source of the original ~450ms scans.
   * MIN(base_rank) keeps the strongest match type for each entry.
   */
  const branches = [
    sql`SELECT e.id AS entry_id, 1 AS base_rank
        FROM dictionary_entries e WHERE e.headword_folded = ${folded}`,
    sql`SELECT f.entry_id, 2
        FROM dictionary_forms f WHERE f.form_folded = ${folded}`,
    sql`SELECT s.entry_id, 3
        FROM dictionary_senses s
        JOIN dictionary_translations t ON t.sense_id = s.id
        WHERE t.language = 'en' AND t.text_norm = ${english}`,
    sql`SELECT e.id, 4
        FROM dictionary_entries e WHERE e.headword_folded LIKE ${prefix}`,
    sql`SELECT f.entry_id, 4
        FROM dictionary_forms f WHERE f.form_folded LIKE ${prefix}`,
    sql`SELECT s.entry_id, 4
        FROM dictionary_senses s
        JOIN dictionary_translations t ON t.sense_id = s.id
        WHERE t.language = 'en' AND t.text_norm LIKE ${enPrefix}`,
  ];

  /*
   * Tier 2: leading-wildcard matching on headwords and English translations.
   * Tier 3 (only if that still finds nothing): the same for inflected forms,
   * which is the most expensive table — it is never run when it is not needed.
   */
  if (includeContains >= 2) {
    branches.push(
      sql`SELECT e.id, 5
          FROM dictionary_entries e WHERE e.headword_folded LIKE ${contains}`,
      sql`SELECT s.entry_id, 5
          FROM dictionary_senses s
          JOIN dictionary_translations t ON t.sense_id = s.id
          WHERE t.language = 'en' AND t.text_norm LIKE ${enContains}`,
    );
  }
  if (includeContains >= 3) {
    branches.push(
      sql`SELECT f.entry_id, 5
          FROM dictionary_forms f WHERE f.form_folded LIKE ${contains}`,
    );
  }

  let union = branches[0];
  for (let index = 1; index < branches.length; index += 1) {
    union = sql`${union} UNION ALL ${branches[index]}`;
  }

  return db.all(sql`
    WITH cand AS (
      SELECT entry_id, MIN(base_rank) AS base_rank
      FROM (${union})
      GROUP BY entry_id
    )
    SELECT
      e.id AS id,
      e.headword AS headword,
      e.article AS article,
      e.part_of_speech AS partOfSpeech,
      e.gender AS gender,
      e.plural AS plural,
      e.genitive AS genitive,
      e.infinitive AS infinitive,
      e.auxiliary_verb AS auxiliaryVerb,
      e.past_participle AS pastParticiple,
      e.prateritum AS prateritum,
      e.comparative AS comparative,
      e.superlative AS superlative,
      e.ipa AS ipa,
      e.syllables AS syllables,
      c.base_rank AS rank,
      (SELECT f.form FROM dictionary_forms f
       WHERE f.entry_id = e.id AND f.form_folded = ${folded} LIMIT 1) AS matchedForm
    FROM cand c
    JOIN dictionary_entries e ON e.id = c.entry_id
    ORDER BY
      rank,
      CASE WHEN e.part_of_speech IN ('noun','verb','adjective','adverb') THEN 0 ELSE 1 END,
      length(e.headword),
      e.headword
    LIMIT ${limit} OFFSET ${offset}
  `) as EntryRow[];
}

function attachSenses(results: SearchResult[]): SearchResult[] {
  if (results.length === 0) return results;
  const db = getDb();
  const entryIds = results.map((r) => r.entryId);

  const senseRows = db
    .select()
    .from(dictionarySenses)
    .where(inArray(dictionarySenses.entryId, entryIds))
    .orderBy(dictionarySenses.position)
    .all();

  const senseIds = senseRows.map((s) => s.id);
  const translationRows = senseIds.length
    ? db
        .select()
        .from(dictionaryTranslations)
        .where(inArray(dictionaryTranslations.senseId, senseIds))
        .orderBy(dictionaryTranslations.position)
        .all()
    : [];
  const exampleRows = db
    .select()
    .from(dictionaryExamples)
    .where(inArray(dictionaryExamples.entryId, entryIds))
    .orderBy(dictionaryExamples.position)
    .all();

  const translationsBySense = new Map<string, string[]>();
  for (const row of translationRows) {
    const list = translationsBySense.get(row.senseId) ?? [];
    list.push(row.text);
    translationsBySense.set(row.senseId, list);
  }

  const examplesByEntry = new Map<string, typeof exampleRows>();
  for (const row of exampleRows) {
    const list = examplesByEntry.get(row.entryId) ?? [];
    list.push(row);
    examplesByEntry.set(row.entryId, list);
  }

  const sensesByEntry = new Map<string, SearchResultSense[]>();
  for (const sense of senseRows) {
    const entryExamples = (examplesByEntry.get(sense.entryId) ?? [])
      .filter((example) => example.senseId === sense.id)
      .slice(0, 2)
      .map((example) => ({ german: example.german, english: example.english }));

    const entry = sensesByEntry.get(sense.entryId) ?? [];
    entry.push({
      id: sense.id,
      position: sense.position,
      definition: sense.definition,
      usageLabel: sense.usageLabel,
      translations: translationsBySense.get(sense.id) ?? [],
      examples: entryExamples,
    });
    sensesByEntry.set(sense.entryId, entry);
  }

  for (const result of results) {
    result.senses = sensesByEntry.get(result.entryId) ?? [];
  }
  return results;
}

export function searchDictionary(options: SearchOptions): SearchResponse {
  const startedAt = performance.now();
  const query = normalizeSearchQuery(options.query);
  const limit = Math.min(
    Math.max(1, options.limit ?? SEARCH_DEFAULT_LIMIT),
    SEARCH_MAX_LIMIT,
  );
  const offset = Math.max(0, options.offset ?? 0);

  if (!query.normalized) {
    return {
      searchedForm: query.original,
      normalized: "",
      results: [],
      hasMore: false,
      tier: "exact-prefix",
      tookMs: 0,
    };
  }

  const take = limit + offset + 1;
  // Escalate only when the indexed tiers produce almost nothing: padding a
  // page with loosely-related rows costs a full scan and returns noise.
  const needsMoreThan = Math.min(3, take);

  let rows = fetchEntryRows(query, take, 0, 1);
  let tier: SearchResponse["tier"] = "exact-prefix";

  if (rows.length < needsMoreThan) {
    const tier2 = fetchEntryRows(query, take, 0, 2);
    if (tier2.length > rows.length) {
      rows = tier2;
      tier = "contains";
    }
  }
  if (rows.length === 0) {
    const tier3 = fetchEntryRows(query, take, 0, 3);
    if (tier3.length > 0) {
      rows = tier3;
      tier = "contains";
    }
  }

  const hasMore = rows.length > take - 1;
  const page = rows.slice(offset, offset + limit);

  const results: SearchResult[] = page.map((row) => ({
    entryId: row.id,
    headword: row.headword,
    article: row.article,
    partOfSpeech: row.partOfSpeech,
    gender: row.gender,
    plural: row.plural,
    genitive: row.genitive,
    infinitive: row.infinitive,
    auxiliaryVerb: row.auxiliaryVerb,
    pastParticiple: row.pastParticiple,
    prateritum: row.prateritum,
    comparative: row.comparative,
    superlative: row.superlative,
    ipa: row.ipa,
    syllables: row.syllables,
    rank: row.rank,
    matchedVia: RANK_TO_KIND[row.rank] ?? "partial",
    matchedForm: row.matchedForm,
    senses: [],
  }));

  attachSenses(results);

  return {
    searchedForm: query.original,
    normalized: query.normalized,
    results,
    hasMore,
    tier,
    tookMs: Math.round((performance.now() - startedAt) * 100) / 100,
  };
}

/** Autocomplete: German headwords first, then English translation terms. */
export function suggestDictionary(
  raw: string,
  limit = SUGGEST_DEFAULT_LIMIT,
): Suggestion[] {
  const query = normalizeSearchQuery(raw);
  // Two characters minimum: one-character prefixes match a large share of the
  // dictionary and make autocomplete both noisy and expensive.
  if (query.normalized.length < 2) return [];

  const db = getDb();
  const folded = query.folded;
  const english = query.normalized;
  const prefix = `${folded}%`;
  const contains = `%${folded}%`;

  const german = db.all(sql`
    SELECT e.headword AS text, e.article AS article, e.part_of_speech AS partOfSpeech,
           CASE WHEN e.headword_folded = ${folded} THEN 0
                WHEN e.headword_folded LIKE ${prefix} THEN 1
                ELSE 2 END AS score
    FROM dictionary_entries e
    WHERE e.headword_folded LIKE ${prefix} OR e.headword_folded LIKE ${contains}
    ORDER BY score, length(e.headword), e.headword
    LIMIT ${limit}
  `) as Array<{ text: string; article: string | null; partOfSpeech: string | null }>;

  const seen = new Set(german.map((row) => row.text.toLocaleLowerCase("de")));
  const suggestions: Suggestion[] = german.map((row) => ({
    type: "de",
    text: row.text,
    article: row.article,
    partOfSpeech: row.partOfSpeech,
  }));

  if (suggestions.length < limit) {
    const englishRows = db.all(sql`
      SELECT DISTINCT t.text AS text
      FROM dictionary_translations t
      WHERE t.text_norm LIKE ${`${english}%`} OR t.text_norm LIKE ${`%${english}%`}
      ORDER BY length(t.text), t.text
      LIMIT ${limit - suggestions.length}
    `) as Array<{ text: string }>;

    for (const row of englishRows) {
      const key = row.text.toLocaleLowerCase("en");
      if (seen.has(key)) continue;
      seen.add(key);
      suggestions.push({ type: "en", text: row.text });
    }
  }

  return suggestions;
}

/** Sanity helper used by tests: total entries the index can reach. */
export function countDictionaryEntries(): number {
  const rows = getDb()
    .select({ value: sql<number>`count(*)` })
    .from(dictionaryEntries)
    .all();
  return Number(rows[0]?.value ?? 0);
}

export { normalizeHeadword, normalizeTranslation, foldGerman, dictionaryForms };
