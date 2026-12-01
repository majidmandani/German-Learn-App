import fs from "node:fs";
import { randomUUID } from "node:crypto";
import readline from "node:readline";
import { createGunzip } from "node:zlib";
import { and, eq, isNull } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  dictionaryEntries,
  dictionaryExamples,
  dictionaryForms,
  dictionaryImportRuns,
  dictionaryRelationships,
  dictionarySenses,
  dictionarySources,
  dictionaryTranslations,
} from "@/db/schema";
import type { DictionarySource } from "./sources";
import { foldGerman, normalizeHeadword } from "./normalize";
import {
  DictionaryParseError,
  parseKaikkiEntry,
  type ParsedEntry,
} from "./parseKaikki";

/**
 * Streaming dictionary import pipeline.
 *
 * Design points (Task 06 §4 and §7):
 *  - reads the source line by line (never the whole file in memory)
 *  - parses → normalises → validates → maps to the internal schema
 *  - inserts in transactional batches
 *  - duplicate detection through the unique (source_id, source_entry_id) index
 *  - resumable: an interrupted run continues from the last consumed line
 *  - cancellable between batches
 *  - reports progress and records every run in `dictionary_import_runs`
 *
 * It runs as a standalone script (`scripts/import-dictionary.ts`), i.e. in its
 * own process, so it can never block the application UI.
 */

export interface ImportCounts {
  processed: number;
  inserted: number;
  skipped: number;
  invalid: number;
  duplicates: number;
  senses: number;
  translations: number;
  examples: number;
  relationships: number;
  forms: number;
}

export interface ImportProgress extends ImportCounts {
  status: "running";
}

export interface ImportOptions {
  source: DictionarySource;
  filePath: string;
  /** Maximum source lines to consume in this run. 0/undefined = all. */
  limit?: number;
  /** Entries per transactional batch. */
  batchSize?: number;
  /** Continue from the last interrupted run for the same file. */
  resume?: boolean;
  /**
   * Only attach inflected forms to entries that are already imported.
   * Used to backfill `dictionary_forms` after the fact.
   */
  formsOnly?: boolean;
  shouldCancel?: () => boolean;
  onProgress?: (progress: ImportProgress) => void;
}

export interface ImportReport extends ImportCounts {
  runId: string;
  status: "completed" | "cancelled" | "failed";
  linesSkippedByResume: number;
  durationMs: number;
  error?: string;
}

const EMPTY_COUNTS: ImportCounts = {
  processed: 0,
  inserted: 0,
  skipped: 0,
  invalid: 0,
  duplicates: 0,
  senses: 0,
  translations: 0,
  examples: 0,
  relationships: 0,
  forms: 0,
};

function ensureSource(source: DictionarySource): string {
  const db = getDb();
  const existing = db
    .select({ id: dictionarySources.id })
    .from(dictionarySources)
    .where(eq(dictionarySources.id, source.id))
    .limit(1)
    .all();
  if (existing.length > 0) return source.id;

  db.insert(dictionarySources)
    .values({
      id: source.id,
      name: source.name,
      edition: source.edition ?? null,
      version: source.version ?? null,
      license: source.license,
      licenseUrl: source.licenseUrl,
      attribution: source.attribution,
      url: source.url,
      importedAt: new Date(),
    })
    .run();
  return source.id;
}

/**
 * Number of source lines already consumed for this file.
 *
 * Any previous run counts — a run stopped early by `--limit` is exactly what a
 * later `--resume` continues from, and a run that already read the whole file
 * correctly resumes to the end (importing nothing new).
 */
function findResumableRun(sourceId: string, filePath: string): number {
  const rows = getDb()
    .select({
      processed: dictionaryImportRuns.recordsProcessed,
      filePath: dictionaryImportRuns.filePath,
    })
    .from(dictionaryImportRuns)
    .where(eq(dictionaryImportRuns.sourceId, sourceId))
    .all();

  return rows
    .filter((row) => row.filePath === filePath)
    .reduce((max, row) => Math.max(max, row.processed), 0);
}

function openLineStream(filePath: string): NodeJS.ReadableStream {
  const stream = fs.createReadStream(filePath);
  return filePath.endsWith(".gz") ? stream.pipe(createGunzip()) : stream;
}

export async function importDictionary(options: ImportOptions): Promise<ImportReport> {
  const { source, filePath } = options;
  const batchSize = Math.max(1, options.batchSize ?? 200);
  const limit = options.limit && options.limit > 0 ? options.limit : 0;

  if (!fs.existsSync(filePath)) {
    throw new Error(`source file not found: ${filePath}`);
  }

  const sourceId = ensureSource(source);
  const formsOnly = options.formsOnly === true;
  const resumeFrom = options.resume ? findResumableRun(sourceId, filePath) : 0;

  const runId = randomUUID();
  const startedAt = new Date();
  getDb()
    .insert(dictionaryImportRuns)
    .values({
      id: runId,
      sourceId,
      filePath,
      status: "running",
      startedAt,
    })
    .run();

  const counts: ImportCounts = { ...EMPTY_COUNTS };
  let batch: ParsedEntry[] = [];
  let cancelled = false;
  let failure: string | undefined;
  const startedMs = Date.now();

  const flush = () => {
    if (batch.length === 0) return;
    const entries = batch;
    batch = [];

    withTransaction((db) => {
      for (const entry of entries) {
        const existing = db
          .select({ id: dictionaryEntries.id })
          .from(dictionaryEntries)
          .where(
            and(
              eq(dictionaryEntries.sourceId, sourceId),
              eq(dictionaryEntries.sourceEntryId, entry.sourceEntryId),
            ),
          )
          .limit(1)
          .all();

        const insertForms = (targetEntryId: string) => {
          const seen = new Set<string>();
          let position = 0;
          for (const inflection of entry.inflections) {
            const folded = foldGerman(inflection.form);
            if (!folded || seen.has(folded)) continue;
            seen.add(folded);
            db.insert(dictionaryForms)
              .values({
                id: randomUUID(),
                entryId: targetEntryId,
                form: inflection.form,
                formNorm: normalizeHeadword(inflection.form),
                formFolded: folded,
                tags: JSON.stringify(inflection.tags),
                position: position++,
              })
              .run();
            counts.forms += 1;
          }
        };

        if (formsOnly) {
          if (existing.length === 0) {
            counts.skipped += 1;
            continue;
          }
          insertForms(existing[0].id);
          continue;
        }

        if (existing.length > 0) {
          counts.duplicates += 1;
          counts.skipped += 1;
          continue;
        }

        const entryId = randomUUID();
        const timestamp = new Date();
        db.insert(dictionaryEntries)
          .values({
            id: entryId,
            sourceId,
            sourceEntryId: entry.sourceEntryId,
            sourceUrl: null,
            headword: entry.headword,
            headwordNorm: entry.headwordNorm,
            headwordFolded: entry.headwordFolded,
            language: "de",
            partOfSpeech: entry.partOfSpeech,
            posRaw: entry.posRaw || null,
            cefrLevel: entry.cefrLevel,
            gender: entry.gender,
            article: entry.article,
            plural: entry.plural,
            genitive: entry.genitive,
            infinitive: entry.infinitive,
            auxiliaryVerb: entry.auxiliaryVerb,
            pastParticiple: entry.pastParticiple,
            prateritum: entry.prateritum,
            separable: entry.separable,
            reflexive: entry.reflexive,
            comparative: entry.comparative,
            superlative: entry.superlative,
            ipa: entry.ipa,
            syllables: entry.syllables,
            stress: entry.stress,
            audioUrl: entry.audioUrl,
            audioAttribution: entry.audioAttribution,
            createdAt: timestamp,
            updatedAt: timestamp,
          })
          .run();
        counts.inserted += 1;
        insertForms(entryId);

        const senseIdsByPosition = new Map<number, string>();

        for (const sense of entry.senses) {
          const senseId = randomUUID();
          senseIdsByPosition.set(sense.position, senseId);
          db.insert(dictionarySenses)
            .values({
              id: senseId,
              entryId,
              sourceSenseId: sense.sourceSenseId,
              position: sense.position,
              definition: sense.definition,
              usageLabel: sense.usageLabel,
              tags: JSON.stringify(sense.tags),
              createdAt: timestamp,
            })
            .run();
          counts.senses += 1;

          for (const translation of sense.translations) {
            db.insert(dictionaryTranslations)
              .values({
                id: randomUUID(),
                senseId,
                language: "en",
                text: translation.text,
                textNorm: translation.textNorm,
                position: translation.position,
              })
              .run();
            counts.translations += 1;
          }

          for (const example of sense.examples) {
            db.insert(dictionaryExamples)
              .values({
                id: randomUUID(),
                entryId,
                senseId,
                german: example.german,
                english: example.english,
                reference: example.reference,
                sourceId,
                attribution: source.attribution,
                position: example.position,
              })
              .run();
            counts.examples += 1;
          }
        }

        for (const relation of entry.relationships) {
          const senseId =
            relation.sensePosition === null
              ? null
              : (senseIdsByPosition.get(relation.sensePosition) ?? null);

          // Resolve the target when it is already imported; otherwise the
          // column stays empty rather than guessing.
          const target = db
            .select({ id: dictionaryEntries.id })
            .from(dictionaryEntries)
            .where(eq(dictionaryEntries.headwordFolded, foldGerman(relation.targetWord)))
            .limit(1)
            .all();

          db.insert(dictionaryRelationships)
            .values({
              id: randomUUID(),
              entryId,
              relationType: relation.relationType,
              targetWord: relation.targetWord,
              targetEntryId: target[0]?.id ?? null,
              senseId,
              position: relation.position,
            })
            .run();
          counts.relationships += 1;
        }
      }
    });
  };

  const rl = readline.createInterface({
    input: openLineStream(filePath),
    crlfDelay: Infinity,
  });

  try {
    for await (const line of rl) {
      // Check the budget before consuming the line so `recordsProcessed`
      // reports exactly how far this run got — that is what `--resume` resumes
      // from.
      if (limit > 0 && counts.processed - resumeFrom >= limit) break;
      if (options.shouldCancel?.()) {
        cancelled = true;
        break;
      }
      counts.processed += 1;
      if (counts.processed <= resumeFrom) continue;
      if (!line.trim()) continue;

      try {
        batch.push(parseKaikkiEntry(line, counts.processed));
      } catch (error) {
        if (error instanceof DictionaryParseError) {
          counts.invalid += 1;
          continue;
        }
        throw error;
      }

      if (batch.length >= batchSize) {
        flush();
        options.onProgress?.({ ...counts, status: "running" });
      }
    }
    flush();
    options.onProgress?.({ ...counts, status: "running" });
  } catch (error) {
    failure = error instanceof Error ? error.message : String(error);
  } finally {
    rl.close();
  }

  const status: ImportReport["status"] = failure
    ? "failed"
    : cancelled
      ? "cancelled"
      : "completed";

  getDb()
    .update(dictionaryImportRuns)
    .set({
      status,
      recordsProcessed: counts.processed,
      recordsInserted: counts.inserted,
      recordsSkipped: counts.skipped,
      recordsInvalid: counts.invalid,
      duplicatesDetected: counts.duplicates,
      sensesInserted: counts.senses,
      translationsInserted: counts.translations,
      examplesInserted: counts.examples,
      relationshipsInserted: counts.relationships,
      finishedAt: new Date(),
      error: failure ?? null,
    })
    .where(eq(dictionaryImportRuns.id, runId))
    .run();

  if (failure) throw new Error(`dictionary import failed: ${failure}`);

  return {
    ...counts,
    runId,
    status,
    linesSkippedByResume: resumeFrom,
    durationMs: Date.now() - startedMs,
  };
}

/** Runs recorded for a source, newest first. */
export function listImportRuns(limit = 10) {
  return getDb()
    .select()
    .from(dictionaryImportRuns)
    .orderBy(dictionaryImportRuns.startedAt)
    .limit(limit)
    .all();
}

/** Convenience used by tests: true when the entry already exists. */
export function entryExists(sourceId: string, sourceEntryId: string): boolean {
  const rows = getDb()
    .select({ id: dictionaryEntries.id })
    .from(dictionaryEntries)
    .where(
      and(
        eq(dictionaryEntries.sourceId, sourceId),
        eq(dictionaryEntries.sourceEntryId, sourceEntryId),
      ),
    )
    .limit(1)
    .all();
  return rows.length > 0;
}

export { isNull };
