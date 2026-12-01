/**
 * Derives grammar exercises from the licensed example sentences already in
 * the database and stores them in `grammar_exercises`.
 *
 *   npx tsx scripts/import-grammar-exercises.ts
 *
 * Nothing is authored here: prompts, answer keys, explanations and hints all
 * come from the source sentences (see src/grammar/seedExercises.ts).
 */
import { seedExercisesFromExamples } from "@/data/repositories/grammarExerciseRepo";
import { EXERCISE_TYPE_LABELS } from "@/grammar/exercises";

try {
  const result = seedExercisesFromExamples();

  console.log(`[exercises] source examples read : ${result.sourceExamples}`);
  console.log(`[exercises] topics covered      : ${result.topicsCovered}`);
  console.log(`[exercises] inserted            : ${result.inserted}`);
  console.log(`[exercises] already present     : ${result.skipped}`);
  console.log("[exercises] by type:");
  for (const [type, count] of Object.entries(result.byType).sort()) {
    const label =
      (EXERCISE_TYPE_LABELS as Record<string, string>)[type] ?? type;
    console.log(`[exercises]   ${label}: ${count}`);
  }
  console.log(
    `[exercises] topics without exercises: ${result.topicsWithoutExercises} ` +
      `(no licensed example sentences)`,
  );
} catch (error) {
  console.error("[exercises] failed:", error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
