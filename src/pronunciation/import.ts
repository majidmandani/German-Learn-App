import fs from "node:fs";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  dictionaryEntries,
  dictionaryExamples,
  pronunciationAudio,
  pronunciationContrasts,
  pronunciationEntries,
  pronunciationExamples,
  pronunciationRelations,
  pronunciationSources,
  pronunciationTopics,
  pronunciationVocabulary,
} from "@/db/schema";
import {
  PRONUNCIATION_TOPICS,
  type PronunciationEntryDef,
} from "./curriculum";

/**
 * Pronunciation content import.
 *
 *   loadReferenceText()   Wikipedia articles → on-disk cache (reproducible)
 *   importPronunciation() curriculum + verified IPA + sourced prose + examples
 *   buildPronunciationReport()  reads the rows back and reports what exists
 *
 * Verification rules:
 *   - An IPA candidate is stored only if the reference article actually
 *     contains it; otherwise it stays NULL and is reported as missing.
 *   - Phonetic explanations are sentences lifted verbatim from the reference
 *     article (attributed), never written here.
 *   - Articulation fields stay NULL unless a source states them.
 *   - Audio and examples come from the imported dictionary — never invented.
 */

const ARTICLES = ["German phonology", "German alphabet"];

const CACHE_DIR = path.join(process.cwd(), "data", "sources");

export const PRONUNCIATION_SOURCES = [
  {
    id: "wikipedia-german-phonology",
    name: "English Wikipedia — German phonology & German alphabet",
    url: "https://en.wikipedia.org/wiki/German_phonology",
    license: "CC BY-SA 4.0",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    attribution:
      "Phonetic transcriptions and phonetic descriptions extracted from the English Wikipedia " +
      "articles “German phonology” and “German alphabet”, © Wikipedia contributors, " +
      "licensed under CC BY-SA 4.0. Retrieved through the MediaWiki API.",
  },
  {
    id: "wiktionary-de-kaikki",
    name: "Wiktionary (German edition)",
    url: "https://kaikki.org/dictionary/German/",
    license: "CC BY-SA 4.0 and GFDL",
    licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    attribution:
      "Example sentences and audio references extracted from German Wiktionary by kaikki.org " +
      "(wiktextract), licensed under CC BY-SA 4.0 and the GNU FDL.",
  },
];

async function fetchArticle(title: string): Promise<string> {
  // Plain-text extracts (one article per request — the API limit for extracts)
  // are used for readable explanations; IPA candidates are verified against the
  // same text, so a symbol the source does not contain stays NULL.
  const params = new URLSearchParams({
    action: "query",
    prop: "extracts",
    explaintext: "1",
    exlimit: "1",
    format: "json",
    formatversion: "2",
    titles: title,
  });
  const response = await fetch(`https://en.wikipedia.org/w/api.php?${params.toString()}`, {
    headers: { "User-Agent": "Deutschwerk-pronunciation-import/1.0 (offline language app)" },
  });
  if (!response.ok) throw new Error(`Wikipedia responded ${response.status}`);
  const payload = (await response.json()) as {
    query?: { pages?: Array<{ extract?: string; missing?: boolean }> };
  };
  const page = payload.query?.pages?.[0];
  if (!page || page.missing || !page.extract) return "";
  return page.extract;
}

/** Cached so the import is reproducible without network access. */
export async function loadReferenceText(options: { refresh?: boolean } = {}): Promise<string> {
  const cache = path.join(CACHE_DIR, "wikipedia-german-pronunciation.txt");
  if (!options.refresh && fs.existsSync(cache)) return fs.readFileSync(cache, "utf8");

  const parts: string[] = [];
  for (const title of ARTICLES) {
    try {
      const text = await fetchArticle(title);
      if (text) parts.push(`\n\n=== ${title} ===\n\n${text}`);
    } catch (error) {
      console.warn(
        `[pronunciation] could not fetch "${title}": ${
          error instanceof Error ? error.message : error
        }`,
      );
    }
  }

  const combined = parts.join("");
  if (combined.trim()) {
    try {
      fs.mkdirSync(CACHE_DIR, { recursive: true });
      fs.writeFileSync(cache, combined, "utf8");
    } catch {
      /* cache is optional */
    }
  }
  return combined;
}

/** True when the reference article actually contains this transcription. */
export function verifyIpa(candidate: string | undefined, reference: string): boolean {
  if (!candidate) return false;
  const bare = candidate.replace(/[/[\]]/g, "").trim();
  if (!bare) return false;
  return reference.includes(bare);
}

/** Lifts a sourced sentence from the reference article that mentions a keyword. */
/** Removes wiki markup so extracted prose reads as plain English. */
function stripMarkup(text: string): string {
  return text
    .replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, " ")
    .replace(/<ref[^>]*\/>/g, " ")
    .replace(/\{\{[^{}]*\}\}/g, " ")
    .replace(/\[\[(?:[^\]|]+\|)?([^\]]+)\]\]/g, "$1")
    .replace(/'''?/g, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ");
}

export function extractExplanation(
  keywords: string[],
  reference: string,
): string | null {
  if (!reference.trim()) return null;
  const sentences = stripMarkup(reference).split(/(?<=[.!?])\s+/);
  for (const keyword of keywords) {
    const needle = keyword.toLocaleLowerCase("en");
    const hit = sentences.find(
      (sentence) =>
        sentence.toLocaleLowerCase("en").includes(needle) &&
        sentence.trim().length > 40 &&
        sentence.trim().length <= 600,
    );
    if (hit) return hit.trim();
  }
  return null;
}

export interface PronunciationImportResult {
  topics: number;
  entries: number;
  verifiedIpa: number;
  missingIpa: number;
  explanations: number;
  examples: number;
  audio: number;
  contrasts: number;
  relations: number;
  vocabularyLinks: number;
}

function ensureSources(): void {
  const db = getDb();
  for (const source of PRONUNCIATION_SOURCES) {
    const existing = db
      .select({ id: pronunciationSources.id })
      .from(pronunciationSources)
      .where(eq(pronunciationSources.id, source.id))
      .limit(1)
      .all();
    if (existing.length > 0) continue;
    db.insert(pronunciationSources)
      .values({ ...source, retrievedAt: new Date() })
      .run();
  }
}

export async function importPronunciation(options: {
  refresh?: boolean;
} = {}): Promise<PronunciationImportResult> {
  const reference = await loadReferenceText(options);
  ensureSources();

  const result: PronunciationImportResult = {
    topics: 0,
    entries: 0,
    verifiedIpa: 0,
    missingIpa: 0,
    explanations: 0,
    examples: 0,
    audio: 0,
    contrasts: 0,
    relations: 0,
    vocabularyLinks: 0,
  };

  withTransaction((db) => {
    for (const [topicIndex, topic] of PRONUNCIATION_TOPICS.entries()) {
      const existingTopic = db
        .select({ id: pronunciationTopics.id })
        .from(pronunciationTopics)
        .where(eq(pronunciationTopics.slug, topic.slug))
        .limit(1)
        .all();

      if (existingTopic.length === 0) {
        db.insert(pronunciationTopics)
          .values({
            id: topic.slug,
            category: topic.category,
            level: topic.level,
            slug: topic.slug,
            name: topic.name,
            kind: topic.kind,
            difficulty: topic.difficulty,
            sortOrder: topicIndex,
            sourceId: PRONUNCIATION_SOURCES[0].id,
            createdAt: new Date(),
          })
          .run();
        result.topics += 1;
      }

      for (const [entryIndex, entry] of topic.entries.entries()) {
        const id = `pron-${entry.slug}`;
        const ipa = verifyIpa(entry.ipa, reference) ? entry.ipa! : null;
        const variants = (entry.ipaVariants ?? []).filter((value) =>
          verifyIpa(value, reference),
        );
        const explanation = extractExplanation(entry.keywords, reference);
        const timestamp = new Date();

        const existing = db
          .select({ id: pronunciationEntries.id })
          .from(pronunciationEntries)
          .where(eq(pronunciationEntries.id, id))
          .limit(1)
          .all();

        if (existing.length === 0) {
          db.insert(pronunciationEntries)
            .values({
              id,
              topicId: topic.slug,
              symbol: entry.symbol,
              ipa,
              ipaVariants: variants.length > 0 ? JSON.stringify(variants) : null,
              syllables: entry.syllables ?? null,
              stress: entry.stress ?? null,
              phoneticExplanation: explanation,
              tongue: null,
              lips: null,
              jaw: null,
              teeth: null,
              airflow: null,
              voicing: null,
              airflowType: null,
              learnerMistakes: null,
              regional: entry.regional ?? null,
              difficulty: entry.difficulty,
              cefr: entry.cefr,
              verified: Boolean(ipa),
              sourceId: PRONUNCIATION_SOURCES[0].id,
              createdAt: timestamp,
              updatedAt: timestamp,
            })
            .run();
          result.entries += 1;
        }

        if (ipa) result.verifiedIpa += 1;
        else result.missingIpa += 1;
        if (explanation) result.explanations += 1;

        // Real example sentences and audio from the imported dictionary.
        for (const seed of entry.examples ?? []) {
          const dictionary = db
            .select({ id: dictionaryEntries.id, audioUrl: dictionaryEntries.audioUrl, audioAttribution: dictionaryEntries.audioAttribution })
            .from(dictionaryEntries)
            .where(eq(dictionaryEntries.headword, seed))
            .limit(1)
            .all();
          if (dictionary.length === 0) continue;
          const dictionaryId = dictionary[0].id;

          const linkId = `pv-${id}-${dictionaryId}`;
          const insertedLink = db
            .insert(pronunciationVocabulary)
            .values({ id: linkId, entryId: id, dictionaryEntryId: dictionaryId })
            .onConflictDoNothing()
            .run();
          if (Number(insertedLink.changes ?? 0) > 0) result.vocabularyLinks += 1;

          const examples = db
            .select({
              german: dictionaryExamples.german,
              english: dictionaryExamples.english,
            })
            .from(dictionaryExamples)
            .where(eq(dictionaryExamples.entryId, dictionaryId))
            .orderBy(dictionaryExamples.position)
            .limit(2)
            .all();

          if (examples.length === 0) continue;
          const existingExamples = db
            .select({ id: pronunciationExamples.id })
            .from(pronunciationExamples)
            .where(eq(pronunciationExamples.entryId, id))
            .limit(1)
            .all();
          if (existingExamples.length > 0) continue;

          examples.forEach((example, index) => {
            db.insert(pronunciationExamples)
              .values({
                id: `px-${id}-${index}`,
                entryId: id,
                german: example.german,
                english: example.english,
                position: index,
                sourceId: PRONUNCIATION_SOURCES[1].id,
              })
              .run();
            result.examples += 1;
          });

          if (dictionary[0].audioUrl) {
            const audioId = `pa-${id}`;
            const insertedAudio = db
              .insert(pronunciationAudio)
              .values({
                id: audioId,
                entryId: id,
                url: dictionary[0].audioUrl,
                attribution: dictionary[0].audioAttribution,
                sourceId: PRONUNCIATION_SOURCES[1].id,
              })
              .onConflictDoNothing()
              .run();
            if (Number(insertedAudio.changes ?? 0) > 0) result.audio += 1;
          }
        }

        // Pronunciation contrasts and related lessons.
        if (entry.contrastWith) {
          const targetId = `pron-${entry.contrastWith}`;
          const exists = db
            .select({ id: pronunciationEntries.id })
            .from(pronunciationEntries)
            .where(eq(pronunciationEntries.id, targetId))
            .limit(1)
            .all();
          if (exists.length > 0) {
            const inserted = db
              .insert(pronunciationContrasts)
              .values({
                id: `pc-${id}-${targetId}`,
                entryId: id,
                targetEntryId: targetId,
                label: entry.contrastNote ?? "pronunciation contrast",
                note: entry.contrastNote ?? null,
              })
              .onConflictDoNothing()
              .run();
            if (Number(inserted.changes ?? 0) > 0) result.contrasts += 1;
          }
        }

        for (const related of entry.related ?? []) {
          const inserted = db
            .insert(pronunciationRelations)
            .values({
              id: `pr-${id}-${related}`,
              entryId: id,
              relationType: "related",
              targetTopicId: related,
            })
            .onConflictDoNothing()
            .run();
          if (Number(inserted.changes ?? 0) > 0) result.relations += 1;
        }
      }
    }
  });

  return result;
}

export interface PronunciationSearchResult {
  id: string;
  symbol: string;
  ipa: string | null;
  topicSlug: string;
  topicName: string;
  category: string;
  cefr: string | null;
  difficulty: number;
  verified: boolean;
}

/**
 * Search by letter/combination/symbol, IPA symbol, category, kind or CEFR
 * level. Matches are index-backed; nothing loads the whole table into memory.
 */
export function searchPronunciation(filter: {
  query?: string;
  category?: string;
  cefr?: string;
  kind?: string;
  limit?: number;
} = {}): PronunciationSearchResult[] {
  const db = getDb();
  const limit = Math.min(Math.max(1, filter.limit ?? 100), 500);
  const query = (filter.query ?? "").trim().toLocaleLowerCase("de");

  const conditions: Array<ReturnType<typeof sql>> = [];
  if (filter.category) conditions.push(sql`topic.category = ${filter.category}`);
  if (filter.cefr) conditions.push(sql`entry.cefr = ${filter.cefr}`);
  if (filter.kind) conditions.push(sql`topic.kind = ${filter.kind}`);
  if (query) {
    const contains = `%${query}%`;
    conditions.push(sql`(
      lower(entry.symbol) LIKE ${contains}
      OR lower(coalesce(entry.ipa, '')) LIKE ${contains}
      OR lower(coalesce(entry.ipa_variants, '')) LIKE ${contains}
      OR lower(entry.phonetic_explanation) LIKE ${contains}
      OR lower(topic.name) LIKE ${contains}
      OR lower(topic.slug) LIKE ${contains}
    )`);
  }

  let where = sql``;
  if (conditions.length > 0) {
    where = sql`WHERE ${conditions[0]}`;
    for (let index = 1; index < conditions.length; index += 1) {
      where = sql`${where} AND ${conditions[index]}`;
    }
  }

  return db.all(sql`
    SELECT entry.id, entry.symbol, entry.ipa, entry.cefr, entry.difficulty,
           entry.verified, topic.slug AS topicSlug, topic.name AS topicName,
           topic.category
    FROM pronunciation_entries entry
    JOIN pronunciation_topics topic ON topic.id = entry.topic_id
    ${where}
    ORDER BY topic.sort_order, entry.symbol
    LIMIT ${limit}
  `) as PronunciationSearchResult[];
}

export interface PronunciationReport {
  topics: number;
  entries: number;
  byCategory: Array<{ category: string; entries: number }>;
  byCefr: Array<{ cefr: string; entries: number }>;
  verifiedIpa: number;
  missingIpa: number;
  missingExplanation: number;
  missingTranslations: number;
  missingArticulation: number;
  withAudio: number;
  withExamples: number;
  contrasts: number;
  relations: number;
  vocabularyLinks: number;
  duplicates: number;
  unverified: number;
  sources: Array<{ name: string; license: string; rows: number }>;
}

export function buildPronunciationReport(): PronunciationReport {
  const db = getDb();
  const count = (query: ReturnType<typeof sql>): number => {
    const rows = db.all(query) as Array<{ value: number | string }>;
    return Number(rows[0]?.value ?? 0);
  };

  const byCategory = db.all(sql`
    SELECT topic.category AS category, count(*) AS n
    FROM pronunciation_entries entry
    JOIN pronunciation_topics topic ON topic.id = entry.topic_id
    GROUP BY topic.category ORDER BY topic.category
  `) as Array<{ category: string; n: number | string }>;

  const byCefr = db.all(sql`
    SELECT coalesce(cefr, 'unset') AS cefr, count(*) AS n
    FROM pronunciation_entries GROUP BY cefr ORDER BY cefr
  `) as Array<{ cefr: string; n: number | string }>;

  const sources = db.all(sql`
    SELECT s.name AS name, s.license AS license,
      (SELECT count(*) FROM pronunciation_entries e WHERE e.source_id = s.id) +
      (SELECT count(*) FROM pronunciation_examples x WHERE x.source_id = s.id) +
      (SELECT count(*) FROM pronunciation_audio a WHERE a.source_id = s.id) AS rows
    FROM pronunciation_sources s
  `) as Array<{ name: string; license: string; rows: number | string }>;

  return {
    topics: count(sql`SELECT count(*) AS value FROM pronunciation_topics`),
    entries: count(sql`SELECT count(*) AS value FROM pronunciation_entries`),
    byCategory: byCategory.map((row) => ({
      category: row.category,
      entries: Number(row.n),
    })),
    byCefr: byCefr.map((row) => ({ cefr: row.cefr, entries: Number(row.n) })),
    verifiedIpa: count(
      sql`SELECT count(*) AS value FROM pronunciation_entries WHERE verified = 1`,
    ),
    missingIpa: count(sql`SELECT count(*) AS value FROM pronunciation_entries WHERE ipa IS NULL`),
    missingExplanation: count(
      sql`SELECT count(*) AS value FROM pronunciation_entries WHERE phonetic_explanation IS NULL`,
    ),
    missingTranslations: count(sql`
      SELECT count(*) AS value FROM pronunciation_entries e
      WHERE NOT EXISTS (SELECT 1 FROM pronunciation_examples x WHERE x.entry_id = e.id AND x.english IS NOT NULL)
    `),
    missingArticulation: count(sql`
      SELECT count(*) AS value FROM pronunciation_entries
      WHERE tongue IS NULL AND lips IS NULL AND jaw IS NULL AND teeth IS NULL
        AND airflow IS NULL AND voicing IS NULL AND airflow_type IS NULL
    `),
    withAudio: count(sql`SELECT count(DISTINCT entry_id) AS value FROM pronunciation_audio`),
    withExamples: count(sql`SELECT count(DISTINCT entry_id) AS value FROM pronunciation_examples`),
    contrasts: count(sql`SELECT count(*) AS value FROM pronunciation_contrasts`),
    relations: count(sql`SELECT count(*) AS value FROM pronunciation_relations`),
    vocabularyLinks: count(sql`SELECT count(*) AS value FROM pronunciation_vocabulary`),
    duplicates: count(sql`
      SELECT coalesce(sum(n - 1), 0) AS value FROM (
        SELECT count(*) AS n FROM pronunciation_entries GROUP BY topic_id, symbol HAVING count(*) > 1
      )
    `),
    unverified: count(
      sql`SELECT count(*) AS value FROM pronunciation_entries WHERE verified = 0`,
    ),
    sources: sources.map((row) => ({
      name: row.name,
      license: row.license,
      rows: Number(row.rows),
    })),
  };
}
