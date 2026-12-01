import type { AnswerKey, ExerciseType } from "./exercises";

/**
 * Derives exercises from **licensed example sentences**.
 *
 * Nothing here writes an answer key: the key is the source sentence itself.
 * Instructions are fixed templates; hints are mechanical reveals (length,
 * first letter) rather than authored hints. No AI-generated or hand-written
 * exercise text is used.
 *
 * `error_correction` and `sentence_transformation` are supported types with no
 * derivation path — a licensed incorrect/transformed sentence pair does not
 * exist in the dataset, so those types receive no content (reported as a gap).
 */

export interface DerivedExercise {
  exerciseType: ExerciseType;
  instruction: string;
  context: string | null;
  prompt: string;
  promptLanguage: "de" | "en";
  options: string[] | null;
  answerKey: AnswerKey;
  explanation: string;
  hints: string[];
  sourceRef: string;
  difficulty: number;
}

const STOPWORDS = new Set([
  "der",
  "die",
  "das",
  "den",
  "dem",
  "des",
  "ein",
  "eine",
  "einer",
  "einen",
  "einem",
  "und",
  "oder",
  "aber",
  "ist",
  "sind",
  "war",
  "hat",
  "haben",
  "ich",
  "du",
  "er",
  "sie",
  "es",
  "wir",
  "ihr",
  "mich",
  "mir",
  "sich",
  "nicht",
  "auch",
  "mit",
  "auf",
  "in",
  "an",
  "von",
  "zu",
  "für",
  "bei",
  "aus",
  "über",
  "unter",
  "nach",
  "vor",
  "bis",
  "so",
  "wie",
  "was",
  "wer",
  "wo",
  "wenn",
  "dass",
  "sich",
]);

function wordsOf(sentence: string): string[] {
  return sentence.split(/\s+/).filter(Boolean);
}

function bare(token: string): string {
  return token.replace(/[.,!?;:„“"()]/g, "");
}

/** Deterministic blank choice: the longest content word, else the longest word. */
export function pickBlank(sentence: string): { word: string; prompt: string } | null {
  const tokens = wordsOf(sentence);
  if (tokens.length < 4) return null;

  let bestIndex = -1;
  let bestScore = -1;
  tokens.forEach((token, index) => {
    const cleaned = bare(token);
    if (cleaned.length < 3) return;
    const score = cleaned.length + (STOPWORDS.has(cleaned.toLocaleLowerCase("de")) ? -4 : 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  if (bestIndex < 0) return null;

  const target = tokens[bestIndex];
  const prompt = tokens
    .map((token, index) => (index === bestIndex ? "____" : token))
    .join(" ");
  return { word: target, prompt };
}

/** Deterministic pseudo-shuffle: rotates by a fixed offset, never random. */
function rotate<T>(items: T[], offset: number): T[] {
  if (items.length < 2) return [...items];
  const step = (offset % items.length) + 1;
  return items.slice(step).concat(items.slice(0, step));
}

function mechanicalHints(answer: string): string[] {
  const trimmed = answer.trim();
  const wordCount = wordsOf(trimmed).length;
  if (wordCount > 1) {
    return [
      `${wordCount} words, starting with “${bare(wordsOf(trimmed)[0]).slice(0, 3)}…”`,
      `It begins with “${bare(wordsOf(trimmed)[0])[0] ?? ""}”`,
    ];
  }
  return [
    `${trimmed.length} characters`,
    `Starts with “${(trimmed[0] ?? "").toLocaleUpperCase("de")}”`,
  ];
}

export interface ExampleSource {
  german: string;
  english: string | null;
  /** Stable reference to the source row (attribution + audit). */
  sourceRef: string;
  /** Other English sentences available as real distractors. */
  distractors?: string[];
}

/**
 * Builds every exercise type that can be derived from one example sentence.
 * Returns an empty array when the sentence has no English translation — the
 * translation-based types cannot be verified without one.
 */
export function deriveExercisesFromExample(
  source: ExampleSource,
  index: number,
): DerivedExercise[] {
  const german = source.german.trim();
  const english = source.english?.trim() ?? null;
  if (!english) return [];

  const out: DerivedExercise[] = [];
  const base = { sourceRef: source.sourceRef, context: german };

  // 1. German → English
  out.push({
    ...base,
    exerciseType: "translate_de_en",
    instruction: "Translate the German sentence into English.",
    prompt: german,
    promptLanguage: "de",
    options: null,
    answerKey: { accepted: [english] },
    explanation: `Source translation: ${english}`,
    hints: mechanicalHints(english),
    difficulty: 2,
  });

  // 2. English → German
  out.push({
    ...base,
    exerciseType: "translate_en_de",
    instruction: "Translate the English sentence into German.",
    prompt: english,
    promptLanguage: "en",
    options: null,
    answerKey: { accepted: [german] },
    explanation: `Source sentence: ${german}`,
    hints: mechanicalHints(german),
    difficulty: 3,
  });

  // 3. Fill the blank (the blanked word is taken from the source sentence)
  const blank = pickBlank(german);
  if (blank) {
    out.push({
      ...base,
      exerciseType: "fill_blank",
      instruction: "Fill in the missing word from the source sentence.",
      prompt: blank.prompt,
      promptLanguage: "de",
      options: null,
      answerKey: { accepted: [blank.word] },
      explanation: `The source sentence reads: ${german}`,
      hints: mechanicalHints(blank.word),
      difficulty: 2,
    });
  }

  // 4. Sentence ordering (tokens of the source sentence)
  const tokens = wordsOf(german);
  if (tokens.length >= 4 && tokens.length <= 14) {
    const shuffled = rotate(tokens, index + 1);
    if (shuffled.join(" ") !== tokens.join(" ")) {
      out.push({
        ...base,
        exerciseType: "sentence_order",
        instruction: "Put the words back in the order of the source sentence.",
        prompt: shuffled.join(" | "),
        promptLanguage: "de",
        options: null,
        answerKey: { accepted: [tokens.join(" ")] },
        explanation: `Source sentence: ${german}`,
        hints: mechanicalHints(tokens.join(" ")),
        difficulty: 3,
      });
    }
  }

  // 5. Multiple choice — correct translation plus real distractor sentences
  const distractors = (source.distractors ?? [])
    .map((text) => text.trim())
    .filter((text) => text && text !== english);
  if (distractors.length >= 1) {
    const chosen = distractors.slice(0, 3);
    const options = rotate([english, ...chosen], index + 2);
    out.push({
      ...base,
      exerciseType: "multiple_choice",
      instruction: "Choose the correct English translation.",
      prompt: german,
      promptLanguage: "de",
      options,
      answerKey: { accepted: [english] },
      explanation: `Source translation: ${english}`,
      hints: mechanicalHints(english),
      difficulty: 1,
    });
  }

  // 6. Short answer — never auto-marked; the learner self-assesses.
  out.push({
    ...base,
    exerciseType: "short_answer",
    instruction: "Write the sentence from memory, then check it against the source.",
    prompt: english,
    promptLanguage: "en",
    options: null,
    answerKey: { accepted: [german] },
    explanation: `Source sentence: ${german}`,
    hints: mechanicalHints(german),
    difficulty: 4,
  });

  return out;
}
