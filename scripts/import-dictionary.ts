/**
 * Dictionary import CLI.
 *
 *   npx tsx scripts/import-dictionary.ts --file=data/sources/kaikki-de.jsonl.gz
 *   npx tsx scripts/import-dictionary.ts --file=... --limit=60000
 *   npx tsx scripts/import-dictionary.ts --file=... --resume
 *   npx tsx scripts/import-dictionary.ts --file=... --report
 *
 * Runs in its own process, so importing never blocks the application.
 */
import path from "node:path";
import { importDictionary } from "@/dictionary/importer";
import { buildDictionaryReport } from "@/dictionary/validate";
import { KAIKKI_DE } from "@/dictionary/sources";

function readFlag(name: string): string | undefined {
  const prefix = `--${name}=`;
  const found = process.argv.find((arg) => arg.startsWith(prefix));
  return found ? found.slice(prefix.length) : undefined;
}

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<void> {
  const file = readFlag("file");
  const limit = Number(readFlag("limit") ?? "0");
  const batchSize = Number(readFlag("batch") ?? "200");

  if (file) {
    const filePath = path.resolve(process.cwd(), file);
    console.log(`[import] source : ${KAIKKI_DE.name} (${KAIKKI_DE.license})`);
    console.log(`[import] file   : ${filePath}`);
    console.log(`[import] limit  : ${limit || "all records"}`);

    let lastLogged = 0;
    const report = await importDictionary({
      source: KAIKKI_DE,
      filePath,
      limit: Number.isFinite(limit) ? limit : 0,
      batchSize: Number.isFinite(batchSize) ? batchSize : 200,
      resume: hasFlag("resume"),
      formsOnly: hasFlag("forms"),
      onProgress: (progress) => {
        if (progress.processed - lastLogged >= 5000) {
          lastLogged = progress.processed;
          console.log(
            `[import] processed=${progress.processed} inserted=${progress.inserted} ` +
              `dupes=${progress.duplicates} invalid=${progress.invalid}`,
          );
        }
      },
    });

    console.log("[import] ------------------------------------------------");
    console.log(`[import] status        : ${report.status}`);
    console.log(`[import] lines read    : ${report.processed}`);
    console.log(`[import] entries added : ${report.inserted}`);
    console.log(`[import] forms added   : ${report.forms}`);
    console.log(`[import] duplicates    : ${report.duplicates}`);
    console.log(`[import] invalid       : ${report.invalid}`);
    console.log(`[import] senses        : ${report.senses}`);
    console.log(`[import] translations  : ${report.translations}`);
    console.log(`[import] examples      : ${report.examples}`);
    console.log(`[import] relationships : ${report.relationships}`);
    console.log(`[import] resumed from  : line ${report.linesSkippedByResume}`);
    console.log(`[import] duration      : ${report.durationMs}ms`);
  }

  if (hasFlag("report") || !file) {
    const report = buildDictionaryReport();
    console.log("\n[report] ------------------------------------------------");
    console.log(`[report] entries              : ${report.totalEntries}`);
    console.log(`[report] unique headwords     : ${report.uniqueHeadwords}`);
    console.log(`[report] unique (folded)      : ${report.uniqueFoldedHeadwords}`);
    console.log(`[report] translations         : ${report.totalTranslations}`);
    console.log(`[report] unique translations  : ${report.uniqueEnglishTranslations}`);
    console.log(`[report] senses               : ${report.totalSenses}`);
    console.log(`[report] examples             : ${report.totalExamples}`);
    console.log(`[report] relationships        : ${report.totalRelationships}`);
    console.log(`[report] with grammar         : ${report.entriesWithGrammar}`);
    console.log(`[report] with IPA             : ${report.entriesWithIpa}`);
    console.log(`[report] with audio           : ${report.entriesWithAudio}`);
    console.log(`[report] duplicates (lemma+pos): ${report.duplicatesByLemmaAndPos}`);
    console.log(`[report] invalid (from runs)  : ${report.invalidRecordsReportedByRuns}`);
    console.log("[report] by part of speech:");
    for (const row of report.byPartOfSpeech) {
      console.log(`[report]   ${row.partOfSpeech.padEnd(14)} ${row.entries}`);
    }
    console.log("[report] by source:");
    for (const row of report.bySource) {
      console.log(`[report]   ${row.name} — ${row.entries} entries — ${row.license}`);
    }
  }
}

main().catch((error) => {
  console.error("[import] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
