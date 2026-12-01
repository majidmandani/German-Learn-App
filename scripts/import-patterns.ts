/**
 * Sentence-pattern import.
 *
 *   npx tsx scripts/import-patterns.ts            # fetch (cached) + import + report
 *   npx tsx scripts/import-patterns.ts --refresh  # re-fetch the source article
 *   npx tsx scripts/import-patterns.ts --report   # report only
 */
import {
  buildPatternReport,
  importPatterns,
  loadPhrasebook,
  parsePhrasebook,
} from "@/patterns/import";

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<void> {
  if (!hasFlag("report")) {
    const wikitext = await loadPhrasebook({ refresh: hasFlag("refresh") });
    console.log(`[patterns] source article loaded (${wikitext.length} chars)`);

    const phrases = parsePhrasebook(wikitext);
    console.log(`[patterns] phrase lines parsed: ${phrases.length}`);

    const result = importPatterns(phrases);
    console.log(`[patterns] categories         : ${result.categories}`);
    console.log(`[patterns] patterns inserted  : ${result.patterns}`);
    console.log(`[patterns] already present    : ${result.skipped}`);
    console.log(`[patterns] examples inserted  : ${result.examples}`);
    console.log(`[patterns] grammar topic links: ${result.grammarLinks}`);
    console.log(`[patterns] per CEFR level     : ${JSON.stringify(result.perLevel)}`);
    console.log(`[patterns] per category       : ${JSON.stringify(result.perCategory)}`);
  }

  const report = buildPatternReport();
  console.log("\n[report] ------------------------------------------------");
  console.log(`[report] patterns              : ${report.patterns}`);
  console.log(`[report] categories            : ${report.categories} (${report.categoriesWithPatterns} with patterns)`);
  console.log(`[report] per level             : ${JSON.stringify(report.perLevel)}`);
  console.log(`[report] missing translations  : ${report.missingTranslations}`);
  console.log(`[report] missing examples      : ${report.missingExamples}`);
  console.log(`[report] invalid CEFR levels   : ${report.invalidCefr}`);
  console.log(`[report] duplicate patterns    : ${report.duplicatePatterns}`);
  console.log(`[report] unverified content    : ${report.unverified}`);
  console.log(`[report] audio references      : ${report.audioReferences}`);
  console.log(`[report] grammar topic links   : ${report.grammarLinks}`);
  console.log(`[report] pattern relations     : ${report.patternRelations}`);
  console.log("[report] categories:");
  for (const category of report.perCategory) {
    console.log(
      `[report]   ${category.slug.padEnd(24)} ${String(category.patterns).padStart(4)}  [${category.defaultCefr ?? "—"}]`,
    );
  }
  console.log("[report] sources:");
  for (const source of report.sources) {
    console.log(`[report]   ${source.name} — ${source.license} — ${source.patterns} pattern(s)`);
  }
}

main().catch((error) => {
  console.error("[patterns] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
