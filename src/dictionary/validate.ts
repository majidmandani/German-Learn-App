import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { dictionaryEntries } from "@/db/schema";

/**
 * Data-quality report over the *actually imported* rows.
 *
 * Every number is computed from the database — never estimated from the source
 * file size — so the report can be compared against the import run counters.
 */

export interface SourceBreakdown {
  sourceId: string;
  name: string;
  license: string;
  attribution: string;
  entries: number;
}

export interface PosBreakdown {
  partOfSpeech: string;
  entries: number;
}

export interface ImportRunSummary {
  id: string;
  status: string;
  processed: number;
  inserted: number;
  invalid: number;
  duplicates: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface DictionaryQualityReport {
  totalEntries: number;
  uniqueHeadwords: number;
  uniqueFoldedHeadwords: number;
  totalTranslations: number;
  uniqueEnglishTranslations: number;
  totalSenses: number;
  totalExamples: number;
  totalRelationships: number;
  entriesWithGrammar: number;
  entriesWithSense: number;
  entriesWithExample: number;
  entriesWithIpa: number;
  entriesWithAudio: number;
  entriesWithSyllables: number;
  entriesWithUsageLabel: number;
  duplicatesByLemmaAndPos: number;
  entriesWithoutSenses: number;
  entriesWithoutPos: number;
  entriesMissingHeadwordNorm: number;
  invalidRecordsReportedByRuns: number;
  bySource: SourceBreakdown[];
  byPartOfSpeech: PosBreakdown[];
  runs: ImportRunSummary[];
  generatedAt: string;
}

const count = (where?: ReturnType<typeof sql>) =>
  getDb()
    .select({ value: sql<number>`count(*)` })
    .from(dictionaryEntries)
    .where(where)
    .all()[0]?.value ?? 0;

export function buildDictionaryReport(): DictionaryQualityReport {
  const db = getDb();

  const scalar = (query: ReturnType<typeof sql>): number => {
    const rows = db.all(query) as Array<{ value: number | string | null }>;
    return Number(rows[0]?.value ?? 0);
  };

  const totalEntries = count();

  const uniqueHeadwords = scalar(
    sql`SELECT count(DISTINCT headword_norm) AS value FROM dictionary_entries`,
  );
  const uniqueFoldedHeadwords = scalar(
    sql`SELECT count(DISTINCT headword_folded) AS value FROM dictionary_entries`,
  );
  const totalTranslations = scalar(sql`SELECT count(*) AS value FROM dictionary_translations`);
  const uniqueEnglishTranslations = scalar(
    sql`SELECT count(DISTINCT text_norm) AS value FROM dictionary_translations`,
  );
  const totalSenses = scalar(sql`SELECT count(*) AS value FROM dictionary_senses`);
  const totalExamples = scalar(sql`SELECT count(*) AS value FROM dictionary_examples`);
  const totalRelationships = scalar(
    sql`SELECT count(*) AS value FROM dictionary_relationships`,
  );

  const entriesWithGrammar = scalar(sql`
    SELECT count(*) AS value FROM dictionary_entries
    WHERE part_of_speech IS NOT NULL
      AND (plural IS NOT NULL OR gender IS NOT NULL OR auxiliary_verb IS NOT NULL
           OR comparative IS NOT NULL OR genitive IS NOT NULL OR past_participle IS NOT NULL)
  `);
  const entriesWithSense = scalar(sql`
    SELECT count(DISTINCT entry_id) AS value FROM dictionary_senses
  `);
  const entriesWithExample = scalar(sql`
    SELECT count(DISTINCT entry_id) AS value FROM dictionary_examples
  `);
  const entriesWithIpa = count(sql`ipa IS NOT NULL`);
  const entriesWithAudio = count(sql`audio_url IS NOT NULL`);
  const entriesWithSyllables = count(sql`syllables IS NOT NULL`);
  const entriesWithUsageLabel = scalar(sql`
    SELECT count(DISTINCT entry_id) AS value FROM dictionary_senses WHERE usage_label IS NOT NULL
  `);

  const duplicatesByLemmaAndPos = scalar(sql`
    SELECT coalesce(sum(n - 1), 0) AS value FROM (
      SELECT count(*) AS n FROM dictionary_entries
      GROUP BY headword_norm, part_of_speech
      HAVING count(*) > 1
    )
  `);

  const entriesWithoutSenses = scalar(sql`
    SELECT count(*) AS value FROM dictionary_entries e
    WHERE NOT EXISTS (SELECT 1 FROM dictionary_senses s WHERE s.entry_id = e.id)
  `);
  const entriesWithoutPos = scalar(sql`
    SELECT count(*) AS value FROM dictionary_entries WHERE part_of_speech IS NULL
  `);
  const entriesMissingHeadwordNorm = scalar(sql`
    SELECT count(*) AS value FROM dictionary_entries WHERE headword_norm = ''
  `);

  const invalidRecordsReportedByRuns = scalar(sql`
    SELECT coalesce(sum(records_invalid), 0) AS value FROM dictionary_import_runs
  `);

  const bySource: SourceBreakdown[] = db.all(sql`
    SELECT s.id AS sourceId, s.name AS name, s.license AS license,
           s.attribution AS attribution,
           count(e.id) AS entries
    FROM dictionary_sources s
    LEFT JOIN dictionary_entries e ON e.source_id = s.id
    GROUP BY s.id, s.name, s.license, s.attribution
    ORDER BY entries DESC
  `) as SourceBreakdown[];

  const byPartOfSpeech: PosBreakdown[] = db.all(sql`
    SELECT coalesce(part_of_speech, '(none)') AS partOfSpeech, count(*) AS entries
    FROM dictionary_entries
    GROUP BY part_of_speech
    ORDER BY entries DESC
  `) as PosBreakdown[];

  const runs: ImportRunSummary[] = db.all(sql`
    SELECT id, status,
           records_processed AS processed,
           records_inserted AS inserted,
           records_invalid AS invalid,
           duplicates_detected AS duplicates,
           started_at AS startedAt,
           finished_at AS finishedAt
    FROM dictionary_import_runs
    ORDER BY started_at DESC
    LIMIT 10
  `) as ImportRunSummary[];

  return {
    totalEntries,
    uniqueHeadwords,
    uniqueFoldedHeadwords,
    totalTranslations,
    uniqueEnglishTranslations,
    totalSenses,
    totalExamples,
    totalRelationships,
    entriesWithGrammar,
    entriesWithSense,
    entriesWithExample,
    entriesWithIpa,
    entriesWithAudio,
    entriesWithSyllables,
    entriesWithUsageLabel,
    duplicatesByLemmaAndPos,
    entriesWithoutSenses,
    entriesWithoutPos,
    entriesMissingHeadwordNorm,
    invalidRecordsReportedByRuns,
    bySource,
    byPartOfSpeech,
    runs,
    generatedAt: new Date().toISOString(),
  };
}
