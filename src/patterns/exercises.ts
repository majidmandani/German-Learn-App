import type { PatternSource } from "./sources";

/**
 * Sentence-construction exercises and their evaluation.
 *
 * Pure module: no database, no React. Every exercise — prompt, model answer,
 * options and instruction — is **derived from imported source content**
 * (`german_template` + `pattern_examples`); nothing is authored here and no
 * audio is referenced.
 */

export const PATTERN_EXERCISE_TYPES = [
  "slot_fill",
  "sentence_build",
  "translate_en_de",
  "context_response",
] as const;

export type PatternExerciseType = (typeof PATTERN_EXERCISE_TYPES)[number];

export const PATTERN_EXERCISE_LABELS: Record<PatternExerciseType, string> = {
  slot_fill: "Fill the slot",
  sentence_build: "Build the sentence",
  translate_en_de: "English → German",
  context_response: "Respond in context",
};

/** Guided recognition → free production. Used to order a practice set. */
export const EXERCISE_DIFFICULTY: Record<PatternExerciseType, number> = {
  slot_fill: 1,
  sentence_build: 2,
  translate_en_de: 3,
  context_response: 4,
};

export interface PatternExercise {
  id: string;
  patternId: string;
  exerciseType: PatternExerciseType;
  instruction: string;
  /** English context / purpose that frames the task. */
  context: string;
  /** English prompt for translation/response tasks, German task otherwise. */
  prompt: string;
  promptLanguage: "de" | "en";
  /** Model answer taken verbatim from the source. */
  answer: string;
  /** Every answer the source supports; comparison is normalised. */
  accepted: string[];
  options: string[] | null;
  difficulty: number;
  sourceRef: string;
}

export type PracticeEvaluation = "correct" | "incorrect" | "uncertain";

export interface PracticeFeedback {
  evaluation: PracticeEvaluation;
  kind: "match" | "word_order" | "missing_words" | "extra_words" | "no_overlap";
  message: string;
  missing: string[];
  extra: string[];
}

/** Normalises an answer for comparison without touching the stored text. */
export function normalizePractice(raw: string): string {
  return raw
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.!?;:„“"()]+$/g, "")
    .toLocaleLowerCase("de")
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue");
}

const tokensOf = (text: string): string[] =>
  normalizePractice(text)
    .split(" ")
    .map((token) => token.replace(/[^\p{L}\p{N}ßäöü-]/gu, ""))
    .filter(Boolean);

/**
 * Meaningful feedback built from a token comparison — never an invented
 * grammar rule. Distinguishes wrong order, missing words, unsuitable words
 * and a complete non-match.
 */
export function explainAnswer(modelAnswer: string, userAnswer: string): PracticeFeedback {
  const model = tokensOf(modelAnswer);
  const user = tokensOf(userAnswer);

  if (model.length === 0 || user.length === 0) {
    return {
      evaluation: "uncertain",
      kind: "no_overlap",
      message: "Nothing to compare yet — write a sentence first.",
      missing: [],
      extra: [],
    };
  }

  const modelCounts = new Map<string, number>();
  for (const token of model) modelCounts.set(token, (modelCounts.get(token) ?? 0) + 1);
  const userCounts = new Map<string, number>();
  for (const token of user) userCounts.set(token, (userCounts.get(token) ?? 0) + 1);

  const missing: string[] = [];
  const extra: string[] = [];
  for (const [token, count] of modelCounts) {
    const have = userCounts.get(token) ?? 0;
    for (let index = have; index < count; index += 1) missing.push(token);
  }
  for (const [token, count] of userCounts) {
    const need = modelCounts.get(token) ?? 0;
    for (let index = need; index < count; index += 1) extra.push(token);
  }

  if (missing.length === 0 && extra.length === 0) {
    const sameOrder =
      model.length === user.length && model.every((token, index) => token === user[index]);
    if (sameOrder) {
      return {
        evaluation: "correct",
        kind: "match",
        message: "Your sentence matches the source sentence.",
        missing: [],
        extra: [],
      };
    }
    return {
      evaluation: "incorrect",
      kind: "word_order",
      message: "All the words are right, but the word order differs from the source.",
      missing: [],
      extra: [],
    };
  }

  if (extra.length === 0) {
    return {
      evaluation: "incorrect",
      kind: "missing_words",
      message: `Missing ${missing.length} word${missing.length === 1 ? "" : "s"} from the source sentence.`,
      missing,
      extra,
    };
  }

  if (missing.length === 0) {
    return {
      evaluation: "incorrect",
      kind: "extra_words",
      message: `The source sentence does not contain ${extra.length} of the words you used.`,
      missing: [],
      extra,
    };
  }

  return {
    evaluation: "incorrect",
    kind: "no_overlap",
    message: "Your answer does not match the source sentence.",
    missing,
    extra,
  };
}

/** Normalised match against every accepted source answer. */
export function matchesAccepted(accepted: readonly string[], answer: string): boolean {
  const user = normalizePractice(answer);
  if (!user) return false;
  return accepted.some((candidate) => normalizePractice(candidate) === user);
}

/** Definitive types are judged outright; open ones never fail silently. */
export function isDefinitive(type: PatternExerciseType): boolean {
  return type === "slot_fill" || type === "sentence_build";
}

export function evaluatePractice(
  exercise: PatternExercise,
  answer: string,
): PracticeFeedback {
  if (matchesAccepted(exercise.accepted, answer)) {
    return {
      evaluation: "correct",
      kind: "match",
      message: "Correct — this matches the source.",
      missing: [],
      extra: [],
    };
  }

  const explained = explainAnswer(exercise.answer, answer);
  if (!isDefinitive(exercise.exerciseType) && explained.kind !== "word_order") {
    return { ...explained, evaluation: "uncertain" };
  }
  return explained;
}

/* ------------------------------------------------------------- derivation */

export interface ExampleSource {
  german: string;
  english: string | null;
  sourceRef: string;
}

export interface DerivablePattern {
  id: string;
  germanTemplate: string;
  purpose: string;
  examples: ExampleSource[];
}

function segmentsOf(template: string): string[] {
  return template.split(/_{3,}/);
}

/** Aligns a template with an example to recover the slot's real value. */
export function slotValueFrom(
  template: string,
  example: string,
): { value: string; prompt: string } | null {
  const segments = segmentsOf(template);
  if (segments.length < 2) return null;

  const prefix = segments[0];
  const suffix = segments[segments.length - 1].trim();
  if (!example.startsWith(prefix)) return null;
  if (!example.endsWith(suffix)) return null;
  if (example.length <= prefix.length + suffix.length) return null;

  const inner = example.slice(prefix.length, example.length - suffix.length).trim();
  if (!inner) return null;

  const prompt = `${prefix}_____`.trimEnd() + (suffix ? ` ${suffix}` : "");
  return { value: inner, prompt };
}

/** Deterministic distractors: real tokens from other examples of the pattern. */
function distractorsFor(pattern: DerivablePattern, correct: string): string[] {
  const pool = new Set<string>();
  for (const example of pattern.examples) {
    for (const token of tokensOf(example.german)) {
      if (token.length >= 3 && token !== normalizePractice(correct)) pool.add(token);
    }
  }
  return Array.from(pool).slice(0, 3);
}

/** Builds every exercise type that can be derived from a pattern's own content. */
export function derivePatternExercises(pattern: DerivablePattern): PatternExercise[] {
  const out: PatternExercise[] = [];
  const base = {
    patternId: pattern.id,
    context: pattern.purpose,
  };

  for (const [index, example] of pattern.examples.entries()) {
    // English → German translation (both sides are source content)
    out.push({
      ...base,
      id: `${pattern.id}::translate::${index}`,
      exerciseType: "translate_en_de",
      instruction: "Write the German sentence for this purpose.",
      prompt: example.english ?? pattern.purpose,
      promptLanguage: "en",
      answer: example.german,
      accepted: Array.from(
        new Set([example.german, pattern.germanTemplate].filter(Boolean)),
      ),
      options: null,
      difficulty: EXERCISE_DIFFICULTY.translate_en_de,
      sourceRef: example.sourceRef,
    });

    // Sentence building: arrange the source sentence's own words
    const words = tokensOf(example.german);
    if (words.length >= 4 && words.length <= 14) {
      const shifted = words.slice(1).concat(words.slice(0, 1));
      if (shifted.join(" ") !== words.join(" ")) {
        out.push({
          ...base,
          id: `${pattern.id}::build::${index}`,
          exerciseType: "sentence_build",
          instruction: "Arrange the words into the source sentence.",
          prompt: shifted.join(" | "),
          promptLanguage: "de",
          answer: example.german,
          accepted: [example.german],
          options: shifted,
          difficulty: EXERCISE_DIFFICULTY.sentence_build,
          sourceRef: example.sourceRef,
        });
      }
    }

    // Context response: purpose as context, source sentence as the answer
    out.push({
      ...base,
      id: `${pattern.id}::context::${index}`,
      exerciseType: "context_response",
      instruction: "Respond appropriately in German to the situation.",
      prompt: pattern.purpose,
      promptLanguage: "en",
      answer: example.german,
      accepted: Array.from(
        new Set([example.german, pattern.germanTemplate].filter(Boolean)),
      ),
      options: null,
      difficulty: EXERCISE_DIFFICULTY.context_response,
      sourceRef: example.sourceRef,
    });
  }

  // Variable-slot exercise: template + example must agree on the slot value
  for (const [index, example] of pattern.examples.entries()) {
    const slot = slotValueFrom(pattern.germanTemplate, example.german);
    if (!slot) continue;

    const distractors = distractorsFor(pattern, slot.value);
    const options = [slot.value, ...distractors];
    out.push({
      ...base,
      id: `${pattern.id}::slot::${index}`,
      exerciseType: "slot_fill",
      instruction: "Fill the slot with a word that completes the template.",
      prompt: slot.prompt,
      promptLanguage: "de",
      answer: slot.value,
      accepted: [slot.value],
      options,
      difficulty: EXERCISE_DIFFICULTY.slot_fill,
      sourceRef: example.sourceRef,
    });
    break; // one slot exercise per pattern keeps practice sets focused
  }

  return out;
}

/* --------------------------------------------------------------- mastery */

export const PATTERN_MASTERY_RULES = {
  masteredCorrect: 3,
  masteredAccuracy: 0.8,
  masteredMinAttempts: 4,
  reviewAccuracy: 0.6,
  reviewMinAttempts: 2,
} as const;

export type PatternMasteryStatus =
  | "not_started"
  | "learning"
  | "review"
  | "mastered";

/**
 * Transparent rule, shown to the learner as implemented:
 * mastered = ≥3 correct answers, ≥80 % accuracy, ≥4 attempts.
 * Opening or viewing a pattern never changes mastery.
 */
export function computePatternMastery(input: {
  attempts: number;
  correct: number;
  exercisesTotal: number;
}): PatternMasteryStatus {
  if (input.attempts === 0) return "not_started";
  const accuracy = input.correct / input.attempts;

  if (
    input.correct >= PATTERN_MASTERY_RULES.masteredCorrect &&
    accuracy >= PATTERN_MASTERY_RULES.masteredAccuracy &&
    input.attempts >= PATTERN_MASTERY_RULES.masteredMinAttempts
  ) {
    return "mastered";
  }

  if (
    accuracy < PATTERN_MASTERY_RULES.reviewAccuracy &&
    input.attempts >= PATTERN_MASTERY_RULES.reviewMinAttempts
  ) {
    return "review";
  }

  return "learning";
}

export interface PatternMasteryView {
  patternId: string;
  exercisesTotal: number;
  attempts: number;
  correct: number;
  incorrect: number;
  repeatedMistakes: number;
  accuracy: number;
  status: PatternMasteryStatus;
  practicedAt: string | null;
  masteredAt: string | null;
}

export type { PatternSource };
