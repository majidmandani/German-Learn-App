/**
 * Grammar curriculum + content import.
 *
 *   npx tsx scripts/import-grammar.ts            # structure + cached/fetched content
 *   npx tsx scripts/import-grammar.ts --refresh  # re-fetch explanation sources
 *   npx tsx scripts/import-grammar.ts --report   # coverage report only
 *
 * Runs in its own process, so a large import never blocks the application.
 */
import { flattenCurriculum } from "@/grammar/curriculum";
import {
  buildCoverageReport,
  importCurriculum,
  importExamples,
  importExplanations,
} from "@/grammar/import";
import { loadExplanations } from "@/grammar/sources";

function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

async function main(): Promise<void> {
  if (!hasFlag("report")) {
    const structure = importCurriculum();
    console.log(
      `[grammar] structure: +${structure.levels} levels, +${structure.categories} categories, ` +
        `+${structure.topics} topics, +${structure.relations} prerequisite relations`,
    );

    const titles = Array.from(
      new Set(
        flattenCurriculum()
          .map((topic) => topic.wikipedia)
          .filter((title): title is string => !!title),
      ),
    );
    console.log(`[grammar] loading ${titles.length} explanation source(s)…`);
    const explanations = await loadExplanations(titles, { refresh: hasFlag("refresh") });
    console.log(`[grammar] ${explanations.size} source article(s) available`);

    const attached = importExplanations(explanations);
    console.log(
      `[grammar] explanations: ${attached.attached} attached, ` +
        `${attached.skippedDuplicate} skipped (source already used by an earlier topic), ` +
        `${attached.missingSource} without an available source`,
    );

    const examples = importExamples();
    console.log(
      `[grammar] examples: ${examples.examples} sentence(s) across ` +
        `${examples.topicsWithExamples} topic(s)`,
    );
  }

  const report = buildCoverageReport();

  console.log("\n[coverage] ------------------------------------------------");
  console.log(`[coverage] levels              : ${report.levels}`);
  console.log(`[coverage] categories          : ${report.categories}`);
  console.log(`[coverage] topics              : ${report.topics}`);
  console.log(`[coverage] topics per level    : ${JSON.stringify(report.topicsByLevel)}`);
  console.log(`[coverage] explanations        : ${report.explanations}`);
  console.log(`[coverage] examples            : ${report.examples}`);
  console.log(
    `[coverage] examples w/o English: ${report.examplesWithoutTranslation}`,
  );
  console.log(`[coverage] common mistakes     : ${report.commonMistakes}`);
  console.log(`[coverage] topic relations     : ${report.relations}`);
  console.log(
    `[coverage] topics explained    : ${report.topicsWithExplanation} / ${report.topics}`,
  );
  console.log(
    `[coverage] topics with examples: ${report.topicsWithExamples} / ${report.topics}`,
  );
  console.log(`[coverage] structure-only      : ${report.structureOnlyTopics}`);

  console.log("[coverage] sources:");
  for (const source of report.sourceDistribution) {
    console.log(`[coverage]   ${source.source} — ${source.license} — ${source.rows} row(s)`);
  }

  const bySeverity = { error: 0, warning: 0 };
  for (const issue of report.issues) bySeverity[issue.severity] += 1;
  console.log(
    `[coverage] issues              : ${report.issues.length} ` +
      `(${bySeverity.error} error, ${bySeverity.warning} warning)`,
  );

  const errors = report.issues.filter((issue) => issue.severity === "error");
  for (const issue of errors.slice(0, 20)) {
    console.log(`[coverage]   ERROR ${issue.code}${issue.topicSlug ? ` @ ${issue.topicSlug}` : ""}: ${issue.detail}`);
  }
  if (errors.length > 20) console.log(`[coverage]   … ${errors.length - 20} more errors`);

  const missingExplanation = report.issues
    .filter((issue) => issue.code === "missing_explanation")
    .map((issue) => issue.topicSlug);
  if (missingExplanation.length > 0) {
    console.log(
      `[coverage] content gaps      : ${missingExplanation.length} topic(s) without an ` +
        `approved explanation (structure only, not generated)`,
    );
  }
}

main().catch((error) => {
  console.error("[grammar] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
