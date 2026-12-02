import {
  AiResponseError,
  chatJson,
  extractJson,
  getAiConfig,
} from "./provider";

/**
 * AI evaluation for spoken-style written answers to German questions.
 *
 * The reference answer is supplied as *one acceptable answer*, never as the
 * only correct answer: the evaluator must accept valid alternatives. Nothing
 * here fabricates a result — an unavailable provider or a malformed response
 * raises a typed error and the learner's answer is preserved by the caller.
 */

export const QA_CATEGORIES = [
  "grammar",
  "word_order",
  "vocabulary",
  "relevance",
  "naturalness",
  "completeness",
  "register",
] as const;

export type QaCategory = (typeof QA_CATEGORIES)[number];

export const QA_CATEGORY_LABELS: Record<QaCategory, string> = {
  grammar: "Grammatical correctness",
  word_order: "Word order",
  vocabulary: "Vocabulary accuracy & range",
  relevance: "Relevance to the question",
  naturalness: "Naturalness",
  completeness: "Completeness",
  register: "Register",
};

/** Broad judgement of the answer as a whole. */
export type AnswerQuality =
  | "strong"
  | "acceptable"
  | "unnatural"
  | "incomplete"
  | "irrelevant"
  | "incorrect";

export interface QaCategoryScore {
  category: QaCategory;
  score: number;
  comment: string;
}

export interface QaCorrection {
  original: string;
  suggestion: string;
  explanation: string;
}

export interface QaEvaluation {
  overall: number;
  quality: AnswerQuality;
  categories: QaCategoryScore[];
  correctedAnswer: string;
  explanation: string;
  corrections: QaCorrection[];
  grammarLessons: string[];
  vocabulary: string[];
  provider: string;
  model: string;
}

export interface QaQuestionSpec {
  cefrLevel: string;
  topic: string;
  question: string;
  /** One acceptable answer from the source — not the only valid one. */
  reference: string[];
  context?: string;
}

const SYSTEM_PROMPT = [
  "You are a patient German tutor evaluating a learner's answer to a German question.",
  "Respond ONLY with a JSON object with exactly these keys:",
  "overall (0-100 number),",
  "quality (one of: strong, acceptable, unnatural, incomplete, irrelevant, incorrect),",
  "categories (array of {category, score, comment} where category is one of: " +
    QA_CATEGORIES.join(", ") + "),",
  "correctedAnswer (the learner's answer improved into natural German, or the same text if already good),",
  "explanation (short English explanation of what went well and what to fix),",
  "corrections (array of {original, suggestion, explanation} in English),",
  "grammarLessons (array of short English descriptions of grammar topics to review),",
  "vocabulary (array of German words to review).",
  "Rules:",
  "- The reference answer is ONE acceptable answer. Any grammatically correct, relevant, natural",
  "  German answer must be judged on its own merits and must not be marked wrong for differing.",
  "- quality='unnatural' means correct but awkward; 'incomplete' means it does not fully answer;",
  "  'irrelevant' means it does not address the question; 'incorrect' means a real grammatical error.",
  "- Never invent corrections that are absent from the learner's answer.",
  "- Score every category from 0 to 100.",
].join(" ");

function clamp(value: unknown, fallback = 0): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function stringArray(value: unknown, max = 20): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, max);
}

const QUALITIES: AnswerQuality[] = [
  "strong",
  "acceptable",
  "unnatural",
  "incomplete",
  "irrelevant",
  "incorrect",
];

/** Validates and normalises a model response into a typed evaluation. */
export function parseQaEvaluation(
  raw: string,
  provider: string,
  model: string,
): QaEvaluation {
  const data = extractJson(raw) as Record<string, unknown>;
  if (!data || typeof data !== "object") {
    throw new AiResponseError("The AI response was not an object.");
  }
  if (data.overall === undefined) {
    throw new AiResponseError("The AI response is missing an overall score.");
  }

  const categories: QaCategoryScore[] = Array.isArray(data.categories)
    ? data.categories
        .filter(
          (item): item is Record<string, unknown> =>
            !!item &&
            typeof item === "object" &&
            QA_CATEGORIES.includes((item as { category?: unknown }).category as QaCategory),
        )
        .map((item) => ({
          category: item.category as QaCategory,
          score: clamp(item.score),
          comment: typeof item.comment === "string" ? item.comment : "",
        }))
    : [];

  if (categories.length === 0) {
    throw new AiResponseError("The AI response did not contain any category scores.");
  }

  const corrections: QaCorrection[] = Array.isArray(data.corrections)
    ? data.corrections
        .filter(
          (item): item is Record<string, unknown> =>
            !!item &&
            typeof item === "object" &&
            typeof (item as { original?: unknown }).original === "string",
        )
        .map((item) => ({
          original: String(item.original ?? "").trim(),
          suggestion: typeof item.suggestion === "string" ? item.suggestion.trim() : "",
          explanation: typeof item.explanation === "string" ? item.explanation : "",
        }))
        .filter((item) => item.original.length > 0)
    : [];

  const quality = QUALITIES.includes(data.quality as AnswerQuality)
    ? (data.quality as AnswerQuality)
    : "acceptable";

  const config = getAiConfig();
  return {
    overall: clamp(data.overall),
    quality,
    categories,
    correctedAnswer:
      typeof data.correctedAnswer === "string" && data.correctedAnswer.trim()
        ? data.correctedAnswer.trim()
        : "",
    explanation: typeof data.explanation === "string" ? data.explanation : "",
    corrections,
    grammarLessons: stringArray(data.grammarLessons),
    vocabulary: stringArray(data.vocabulary, 30),
    provider: config?.provider ?? provider,
    model: config?.model ?? model,
  };
}

export function buildQaPrompt(spec: QaQuestionSpec, answer: string): {
  system: string;
  user: string;
} {
  const user = [
    `CEFR level: ${spec.cefrLevel}`,
    `Topic: ${spec.topic}`,
    spec.context ? `Context: ${spec.context}` : null,
    "",
    `German question: ${spec.question}`,
    `One acceptable answer from the source: ${spec.reference.join(" / ") || "(none provided)"}`,
    "The learner may answer differently as long as it is correct, relevant and natural.",
    "",
    "--- Learner's answer ---",
    answer,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return { system: SYSTEM_PROMPT, user };
}

/** Runs the evaluation. Throws typed errors; never invents a result. */
export async function evaluateAnswer(
  spec: QaQuestionSpec,
  answer: string,
): Promise<QaEvaluation> {
  const { system, user } = buildQaPrompt(spec, answer);
  const raw = await chatJson(system, user);
  const config = getAiConfig();
  return parseQaEvaluation(raw, config?.provider ?? "unknown", config?.model ?? "unknown");
}
