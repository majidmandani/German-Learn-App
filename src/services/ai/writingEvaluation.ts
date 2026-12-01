import {
  AiResponseError,
  chatJson,
  extractJson,
  getAiConfig,
} from "./provider";

/**
 * AI evaluation for German writing submissions.
 *
 * The prompt asks for a strict JSON document; `parseEvaluation` validates and
 * clamps every field, so a malformed or partial model response becomes a typed
 * error instead of a half-truth. Nothing here invents a score when the
 * provider is unavailable — it throws.
 */

export const EVALUATION_CATEGORIES = [
  "grammar",
  "spelling",
  "punctuation",
  "word_choice",
  "sentence_structure",
  "vocabulary_range",
  "coherence",
  "relevance",
  "register",
] as const;

export type EvaluationCategory = (typeof EVALUATION_CATEGORIES)[number];

export const CATEGORY_LABELS: Record<EvaluationCategory, string> = {
  grammar: "Grammar",
  spelling: "Spelling",
  punctuation: "Punctuation",
  word_choice: "Word choice",
  sentence_structure: "Sentence structure & word order",
  vocabulary_range: "Vocabulary range",
  coherence: "Coherence & cohesion",
  relevance: "Relevance to the topic",
  register: "Register & naturalness",
};

export interface CategoryScore {
  category: EvaluationCategory;
  score: number;
  comment: string;
}

export interface WritingCorrection {
  original: string;
  suggestion: string;
  category: string;
  explanation: string;
  germanExample: string;
  /** `error` = grammatically wrong; `style` = correct but improvable. */
  kind: "error" | "style";
}

export interface WritingEvaluation {
  overall: number;
  categories: CategoryScore[];
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  grammarLessons: string[];
  vocabulary: string[];
  corrections: WritingCorrection[];
  correctedText: string;
  summary: string;
  provider: string;
  model: string;
}

export interface WritingExerciseSpec {
  cefrLevel: string;
  topic: string;
  taskType: string;
  grammarFocus: string[];
  targetVocabulary: string[];
  minWords: number | null;
  maxWords: number | null;
  instructions: string | null;
}

const SYSTEM_PROMPT = [
  "You are a careful German language tutor for adult learners.",
  "Evaluate the learner's German text against the assignment.",
  "Respond ONLY with a JSON object using exactly these keys:",
  "overall (0-100 number),",
  "categories (array of {category, score, comment} where category is one of: " +
    EVALUATION_CATEGORIES.join(", ") + "),",
  "strengths (array of strings), weaknesses (array of strings),",
  "recommendations (array of strings),",
  "grammarLessons (array of short English descriptions of grammar topics to review),",
  "vocabulary (array of German words to review),",
  "corrections (array of {original, suggestion, category, explanation, germanExample, kind}) where kind is 'error' or 'style',",
  "correctedText (the full corrected German text),",
  "summary (a short English paragraph).",
  "Rules:",
  "- Explanations and comments are written in English.",
  "- germanExample must be a short, natural German sentence demonstrating the rule.",
  "- kind='error' only for genuinely incorrect German; use kind='style' for correct but unnatural alternatives.",
  "- Never penalise a grammatically correct alternative merely because it differs from a suggested answer.",
  "- Do not invent corrections that are not present in the text.",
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

function isCategory(value: unknown): value is EvaluationCategory {
  return typeof value === "string" && (EVALUATION_CATEGORIES as readonly string[]).includes(value);
}

/** Validates and normalises a model response into a typed evaluation. */
export function parseEvaluation(raw: string, provider: string, model: string): WritingEvaluation {
  const data = extractJson(raw) as Record<string, unknown>;
  if (!data || typeof data !== "object") {
    throw new AiResponseError("The AI response was not an object.");
  }

  if (typeof data.overall !== "number" && typeof data.overall !== "string") {
    throw new AiResponseError("The AI response is missing an overall score.");
  }

  const categories: CategoryScore[] = Array.isArray(data.categories)
    ? data.categories
        .filter(
          (item): item is Record<string, unknown> =>
            !!item && typeof item === "object" && isCategory((item as { category?: unknown }).category),
        )
        .map((item) => ({
          category: item.category as EvaluationCategory,
          score: clamp(item.score),
          comment: typeof item.comment === "string" ? item.comment : "",
        }))
    : [];

  const corrections: WritingCorrection[] = Array.isArray(data.corrections)
    ? data.corrections
        .filter(
          (item): item is Record<string, unknown> =>
            !!item && typeof item === "object" && typeof (item as { original?: unknown }).original === "string",
        )
        .map((item): WritingCorrection => ({
          original: String(item.original ?? "").trim(),
          suggestion: typeof item.suggestion === "string" ? item.suggestion.trim() : "",
          category: typeof item.category === "string" ? item.category : "grammar",
          explanation: typeof item.explanation === "string" ? item.explanation : "",
          germanExample:
            typeof item.germanExample === "string" ? item.germanExample : "",
          kind: item.kind === "style" ? "style" : "error",
        }))
        .filter((item) => item.original.length > 0)
    : [];

  if (categories.length === 0) {
    throw new AiResponseError("The AI response did not contain any category scores.");
  }

  const config = getAiConfig();
  return {
    overall: clamp(data.overall),
    categories,
    strengths: stringArray(data.strengths),
    weaknesses: stringArray(data.weaknesses),
    recommendations: stringArray(data.recommendations),
    grammarLessons: stringArray(data.grammarLessons),
    vocabulary: stringArray(data.vocabulary, 30),
    corrections,
    correctedText:
      typeof data.correctedText === "string" && data.correctedText.trim()
        ? data.correctedText
        : "",
    summary: typeof data.summary === "string" ? data.summary : "",
    provider: config?.provider ?? provider,
    model: config?.model ?? model,
  };
}

export function buildPrompts(spec: WritingExerciseSpec, text: string): {
  system: string;
  user: string;
} {
  const wordCount = text.trim().split(/\s+/).filter(Boolean).length;
  const user = [
    `CEFR level: ${spec.cefrLevel}`,
    `Task type: ${spec.taskType}`,
    `Topic: ${spec.topic}`,
    spec.grammarFocus.length
      ? `Required grammar structures: ${spec.grammarFocus.join(", ")}`
      : null,
    spec.targetVocabulary.length
      ? `Target vocabulary: ${spec.targetVocabulary.join(", ")}`
      : null,
    spec.minWords ? `Minimum words: ${spec.minWords}` : null,
    spec.maxWords ? `Maximum words: ${spec.maxWords}` : null,
    spec.instructions ? `Instructions: ${spec.instructions}` : null,
    `Actual word count: ${wordCount}`,
    "",
    "--- Learner's text ---",
    text,
  ]
    .filter((line) => line !== null)
    .join("\n");

  return { system: SYSTEM_PROMPT, user };
}

/**
 * Runs the evaluation. Throws `AiUnavailableError` when no provider is
 * configured and `AiResponseError` for timeouts / malformed responses — the
 * caller keeps the submitted text either way.
 */
export async function evaluateWriting(
  spec: WritingExerciseSpec,
  text: string,
): Promise<WritingEvaluation> {
  const { system, user } = buildPrompts(spec, text);
  const raw = await chatJson(system, user);
  const config = getAiConfig();
  return parseEvaluation(raw, config?.provider ?? "unknown", config?.model ?? "unknown");
}
