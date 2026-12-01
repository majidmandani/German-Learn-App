/**
 * Search performance benchmark against the actually imported dataset.
 *
 *   npx tsx scripts/benchmark-search.ts
 *
 * Reports p50/p95/max latency per query class over the live database — no
 * synthetic claims, every number comes from real queries.
 */
import { countDictionaryEntries, searchDictionary, suggestDictionary } from "@/dictionary/search";

interface Case {
  label: string;
  query: string;
  kind: "exact" | "prefix" | "contains" | "english" | "inflection" | "empty";
}

const CASES: Case[] = [
  { label: "exact German headword", query: "Haus", kind: "exact" },
  { label: "exact German headword (umlaut)", query: "schön", kind: "exact" },
  { label: "prefix", query: "geh", kind: "prefix" },
  { label: "prefix (long)", query: "wörter", kind: "prefix" },
  { label: "contains (worst case)", query: "sammlung", kind: "contains" },
  { label: "English → German", query: "house", kind: "english" },
  { label: "English multi-word", query: "to make a decision", kind: "english" },
  { label: "inflected form", query: "Häuser", kind: "inflection" },
  { label: "inflected form", query: "gegangen", kind: "inflection" },
  { label: "ß / ss variant", query: "Strasse", kind: "exact" },
  { label: "empty query", query: "", kind: "empty" },
];

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, index)];
}

function measure(query: string, runs: number) {
  searchDictionary({ query }); // warm-up
  const samples: number[] = [];
  for (let i = 0; i < runs; i += 1) {
    const started = performance.now();
    const response = searchDictionary({ query, limit: 25 });
    samples.push(performance.now() - started);
    if (i === 0 && query) {
      // touch the payload so lazy work is not excluded from later runs
      void response.results.length;
    }
  }
  samples.sort((a, b) => a - b);
  return {
    p50: percentile(samples, 50),
    p95: percentile(samples, 95),
    max: samples[samples.length - 1],
  };
}

function main() {
  const entries = countDictionaryEntries();
  console.log(`[bench] imported entries: ${entries}`);
  console.log(`[bench] runs per case    : 40`);
  console.log("");
  console.log(
    `${"query class".padEnd(26)} ${"query".padEnd(22)} ${"p50".padStart(8)} ${"p95".padStart(8)} ${"max".padStart(8)}`,
  );
  console.log("-".repeat(78));

  let worstP95 = 0;
  for (const testCase of CASES) {
    const stats = measure(testCase.query, 40);
    worstP95 = Math.max(worstP95, stats.p95);
    console.log(
      `${testCase.label.padEnd(26)} ${(testCase.query || "(empty)").padEnd(22)} ` +
        `${stats.p50.toFixed(1).padStart(7)}ms ${stats.p95.toFixed(1).padStart(7)}ms ${stats.max.toFixed(1).padStart(7)}ms`,
    );
  }

  console.log("");
  const suggestStart = performance.now();
  for (let i = 0; i < 40; i += 1) suggestDictionary("geh");
  const suggestMs = (performance.now() - suggestStart) / 40;
  console.log(`[bench] autocomplete average : ${suggestMs.toFixed(1)}ms`);

  const pageStart = performance.now();
  searchDictionary({ query: "geh", limit: 25, offset: 25 });
  console.log(
    `[bench] second page (offset 25): ${(performance.now() - pageStart).toFixed(1)}ms`,
  );
  console.log(`[bench] worst p95 across cases: ${worstP95.toFixed(1)}ms`);
}

main();
