/**
 * Pronunciation curriculum import.
 *
 *   npx tsx scripts/import-pronunciation.ts
 *   npx tsx scripts/import-pronunciation.ts --refresh   # re-fetch references
 *   npx tsx scripts/import-pronunciation.ts --report    # report only
 */
import {
  buildPronunciationReport,
  importPronunciation,
} from "@/pronunciation/import";

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<void> {
  if (!hasFlag("report")) {
    const result = await importPronunciation({ refresh: hasFlag("refresh") });
    console.log(`[pronunciation] topics added       : ${result.topics}`);
    console.log(`[pronunciation] entries added     : ${result.entries}`);
    console.log(`[pronunciation] IPA verified      : ${result.verifiedIpa}`);
    console.log(`[pronunciation] IPA not verified  : ${result.missingIpa}`);
    console.log(`[pronunciation] explanations      : ${result.explanations}`);
    console.log(`[pronunciation] examples          : ${result.examples}`);
    console.log(`[pronunciation] audio references  : ${result.audio}`);
    console.log(`[pronunciation] contrasts         : ${result.contrasts}`);
    console.log(`[pronunciation] vocabulary links  : ${result.vocabularyLinks}`);
  }

  const report = buildPronunciationReport();
  console.log("\n[report] ------------------------------------------------");
  console.log(`[report] topics                  : ${report.topics}`);
  console.log(`[report] entries                 : ${report.entries}`);
  console.log(`[report] by category             : ${JSON.stringify(report.byCategory)}`);
  console.log(`[report] by CEFR                 : ${JSON.stringify(report.byCefr)}`);
  console.log(`[report] IPA verified            : ${report.verifiedIpa}`);
  console.log(`[report] IPA missing             : ${report.missingIpa}`);
  console.log(`[report] missing explanations    : ${report.missingExplanation}`);
  console.log(`[report] missing translations    : ${report.missingTranslations}`);
  console.log(`[report] missing articulation    : ${report.missingArticulation}`);
  console.log(`[report] entries with audio      : ${report.withAudio}`);
  console.log(`[report] entries with examples   : ${report.withExamples}`);
  console.log(`[report] contrasts               : ${report.contrasts}`);
  console.log(`[report] related lessons         : ${report.relations}`);
  console.log(`[report] vocabulary links        : ${report.vocabularyLinks}`);
  console.log(`[report] duplicates              : ${report.duplicates}`);
  console.log(`[report] unverified (no IPA)     : ${report.unverified}`);
  console.log("[report] sources:");
  for (const source of report.sources) {
    console.log(`[report]   ${source.name} — ${source.license} — ${source.rows} row(s)`);
  }
}

main().catch((error) => {
  console.error("[pronunciation] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
