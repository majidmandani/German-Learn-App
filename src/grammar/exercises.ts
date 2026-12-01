/**
 * Exercise types and answer evaluation.
 *
 * Pure module: no database, no React. Content (prompts, answer keys) lives in
 * `grammar_exercises`; this file only knows how to judge an answer.
 *
 * Design rules enforced here:
 *  - No answer key is invented — every key comes from licensed source data.
 *  - Types with a single objectively verifiable answer are judged definitively.
 *  - Open-ended types never return "incorrect" on a mismatch: they return
 *    `uncertain`, and the learner decides (see `requiresSelfAssessment`).
 */

export const EXERCISE_TYPES = [
  "multiple_choice",
  "fill_blank",
  "sentence_order",
  "error_correction",
  "sentence_transformation",
  "translate_de_en",
  "translate_en_de",
  "short_answer",
] as const;

export type ExerciseType = (typeof EXERCISE_TYPES)[number];

export type Evaluation = "correct" | "incorrect" | "uncertain";

/**
 * What actually gets stored. `self_*` values record the learner's own
 * judgement after an uncertain answer — never an automatic verdict.
 */
export type StoredEvaluation = Evaluation | "self_correct" | "self_incorrect";

export const EXERCISE_TYPE_LABELS: Record<ExerciseType, string> = {
  multiple_choice: "Multiple choice",
  fill_blank: "Fill in the blank",
  sentence_order: "Sentence ordering",
  error_correction: "Error correction",
  sentence_transformation: "Sentence transformation",
  translate_de_en: "German → English",
  translate_en_de: "English → German",
  short_answer: "Short answer",
};

/** Types whose answer is objectively fixed by construction. */
const DEFINITIVE_TYPES = new Set<ExerciseType>(["multiple_choice", "sentence_order"]);

export function isDefinitiveType(type: ExerciseType): boolean {
  return DEFINITIVE_TYPES.has(type);
}

/** Types that must never be auto-marked wrong on a mismatch. */
export function requiresSelfAssessment(type: ExerciseType): boolean {
  return !DEFINITIVE_TYPES.has(type);
}

export interface AnswerKey {
  /** Accepted answers; comparison is normalised, so casing/punctuation vary. */
  accepted: string[];
}

export interface EvaluationResult {
  evaluation: Evaluation;
  /** The accepted answer that matched, when one did. */
  matched: string | null;
}

/**
 * Lenient but linguistically safe normalisation for answer comparison:
 * whitespace, case, edge punctuation, and German spelling variants
 * (ß↔ss, ü↔ue) are treated as the same answer. The original text is never
 * altered — this is only used for matching.
 */
export function normalizeAnswer(raw: string): string {
  return raw
    .normalize("NFC")
    .trim()
    .replace(/\s+/g, " ")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
    .toLocaleLowerCase("de")
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue");
}

export function evaluateAnswer(key: AnswerKey, userAnswer: string): EvaluationResult {
  const user = normalizeAnswer(userAnswer);
  if (!user) return { evaluation: "uncertain", matched: null };

  for (const candidate of key.accepted) {
    if (normalizeAnswer(candidate) === user) {
      return { evaluation: "correct", matched: candidate };
    }
  }
  return { evaluation: "uncertain", matched: null };
}

/** Definitive types turn a non-match into a hard "incorrect". */
export function evaluateTyped(
  type: ExerciseType,
  key: AnswerKey,
  userAnswer: string,
): EvaluationResult {
  const result = evaluateAnswer(key, userAnswer);
  if (result.evaluation === "uncertain" && isDefinitiveType(type)) {
    return { evaluation: "incorrect", matched: null };
  }
  return result;
}

export interface ExerciseView {
  id: string;
  topicId: string;
  exerciseType: ExerciseType;
  difficulty: number;
  instruction: string;
  context: string | null;
  prompt: string;
  promptLanguage: string;
  options: string[] | null;
  explanation: string | null;
  hints: string[];
  sourceAttribution: string | null;
  position: number;
  total: number;
}

export interface AttemptResult {
  attemptId: string;
  evaluation: StoredEvaluation;
  matched: string | null;
  correctAnswer: string;
  explanation: string | null;
  repeatedMistake: boolean;
}

export interface TopicMastery {
  topicId: string;
  exercisesTotal: number;
  exercisesAttempted: number;
  exercisesCorrect: number;
  attempts: number;
  correct: number;
  incorrect: number;
  hintsUsed: number;
  accuracy: number;
  status: "not_started" | "learning" | "review" | "mastered";
  masteredAt: string | null;
}

/**
 * Transparent mastery rule — displayed to the learner exactly as implemented:
 *
 *   mastered  : ≥ 60 % of the topic's exercises answered correctly
 *               (at least 3 exercises), overall accuracy ≥ 80 %,
 *               and at least 3 attempts
 *   review    : accuracy < 60 % after at least 2 attempts
 *   learning  : at least one attempt, but not yet mastered
 *   not_started : no attempts
 *
 * Opening or completing a lesson never changes mastery.
 */
export const MASTERY_RULES = {
  masteredExerciseRatio: 0.6,
  masteredMinExercises: 3,
  masteredAccuracy: 0.8,
  masteredMinAttempts: 3,
  reviewAccuracy: 0.6,
  reviewMinAttempts: 2,
} as const;

export function computeMastery(input: {
  exercisesTotal: number;
  attempts: number;
  correct: number;
  incorrect: number;
  exercisesAttempted: number;
  exercisesCorrect: number;
}): TopicMastery["status"] {
  if (input.attempts === 0) return "not_started";

  const accuracy = input.attempts > 0 ? input.correct / input.attempts : 0;

  const requiredExercises = Math.max(
    MASTERY_RULES.masteredMinExercises,
    Math.ceil(input.exercisesTotal * MASTERY_RULES.masteredExerciseRatio),
  );
  const exercisesOk =
    input.exercisesCorrect >= Math.min(requiredExercises, input.exercisesTotal) &&
    input.exercisesCorrect >=
      Math.min(MASTERY_RULES.masteredMinExercises, input.exercisesTotal);

  if (
    exercisesOk &&
    accuracy >= MASTERY_RULES.masteredAccuracy &&
    input.attempts >= MASTERY_RULES.masteredMinAttempts
  ) {
    return "mastered";
  }

  if (
    accuracy < MASTERY_RULES.reviewAccuracy &&
    input.attempts >= MASTERY_RULES.reviewMinAttempts
  ) {
    return "review";
  }

  return "learning";
}
