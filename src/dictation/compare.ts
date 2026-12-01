/**
 * German-aware transcription comparison.
 *
 * Pure module: no database, no DOM. Designed so that meaningful spelling
 * distinctions are preserved while legitimate variants are accepted:
 *
 *   - `Straße` vs `Strasse` (and ü/ue style transliterations) are treated as
 *     the same spelling and never penalised.
 *   - Capitalisation, punctuation, umlauts (ä ö ü), ß and word boundaries are
 *     classified separately so the feedback can explain each one.
 *   - Spelling accuracy is reported separately from punctuation and
 *     capitalisation, exactly as the UI displays them.
 *
 * Scoring weights (documented, not derived):
 *   overall = 0.75 · spelling + 0.15 · capitalisation + 0.10 · punctuation
 */

export type DifferenceKind =
  | "missing_word"
  | "extra_word"
  | "wrong_char"
  | "umlaut"
  | "sharp_s"
  | "case"
  | "punctuation"
  | "word_boundary";

export interface TranscriptionDifference {
  kind: DifferenceKind;
  /** English explanation shown to the learner. */
  explanation: string;
  reference: string;
  actual: string;
}

export interface TranscriptionComparison {
  /** 0..1 */
  overall: number;
  spelling: number;
  capitalization: number;
  punctuation: number;
  missingWords: string[];
  extraWords: string[];
  differences: TranscriptionDifference[];
  corrected: string;
}

const SHARP_S = "ß";
const UMLAUTS = "äöüÄÖÜ";

const stripPunctuation = (text: string): string =>
  text.replace(/[.,!?;:„“"()„“”’\[\]]/g, "");

const lettersOf = (text: string): number => (text.match(/\p{L}/gu) ?? []).length;

/** Legitimate spelling equivalence: ß↔ss and ü↔ue style transliterations. */
function foldForComparison(text: string): string {
  return text
    .normalize("NFC")
    .toLocaleLowerCase("de")
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue");
}

const words = (text: string): string[] =>
  text.trim().split(/\s+/).filter((word) => word.length > 0);

function punctuationOf(text: string): string[] {
  return text.match(/[.,!?;:„“"()]/g) ?? [];
}

interface AlignedOp {
  type: "eq" | "del" | "ins";
  ref?: number;
  user?: number;
}

/** Longest common subsequence over string keys, keeping the source indices. */
function alignIndices(refKeys: string[], userKeys: string[]): AlignedOp[] {
  const n = refKeys.length;
  const m = userKeys.length;
  const table: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      table[i][j] =
        refKeys[i] === userKeys[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }

  const ops: AlignedOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (refKeys[i] === userKeys[j]) {
      ops.push({ type: "eq", ref: i, user: j });
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1]) {
      ops.push({ type: "del", ref: i });
      i++;
    } else {
      ops.push({ type: "ins", user: j });
      j++;
    }
  }
  while (i < n) {
    ops.push({ type: "del", ref: i });
    i++;
  }
  while (j < m) {
    ops.push({ type: "ins", user: j });
    j++;
  }
  return ops;
}

type PairedOp =
  | { type: "eq"; ref: number; user: number }
  | { type: "sub"; ref: number; user: number }
  | { type: "missing"; ref: number }
  | { type: "extra"; user: number };

/** Turns adjacent delete+insert pairs into substitutions so they can be classified. */
function pairOps(ops: AlignedOp[]): PairedOp[] {
  const paired: PairedOp[] = [];
  for (let index = 0; index < ops.length; index += 1) {
    const op = ops[index];
    const next = ops[index + 1];
    if (op.type === "del" && next?.type === "ins") {
      paired.push({ type: "sub", ref: op.ref as number, user: next.user as number });
      index += 1;
    } else if (op.type === "ins" && next?.type === "del") {
      paired.push({ type: "sub", ref: next.ref as number, user: op.user as number });
      index += 1;
    } else if (op.type === "eq") {
      paired.push({ type: "eq", ref: op.ref as number, user: op.user as number });
    } else if (op.type === "del") {
      paired.push({ type: "missing", ref: op.ref as number });
    } else {
      paired.push({ type: "extra", user: op.user as number });
    }
  }
  return paired;
}

function classifySubstitution(refChar: string, userChar: string): DifferenceKind | null {
  if (refChar === userChar) return null;
  if (foldForComparison(refChar) === foldForComparison(userChar)) return null; // accepted variant
  if (refChar.toLocaleLowerCase("de") === userChar.toLocaleLowerCase("de")) return "case";
  if (refChar === SHARP_S || userChar === SHARP_S) return "sharp_s";
  if (UMLAUTS.includes(refChar) || UMLAUTS.includes(userChar)) return "umlaut";
  if (!/\p{L}/u.test(refChar) && !/\p{L}/u.test(userChar)) return "punctuation";
  return "wrong_char";
}

const KIND_EXPLANATIONS: Record<DifferenceKind, string> = {
  missing_word: "A word from the recording is missing.",
  extra_word: "You added a word that is not in the recording.",
  wrong_char: "A letter differs from the reference transcription.",
  umlaut: "An umlaut (ä, ö, ü) is missing or wrong.",
  sharp_s: "The ß is used incorrectly here.",
  case: "Capitalisation does not match the reference.",
  punctuation: "Punctuation differs from the reference.",
  word_boundary: "The words are joined or split differently.",
};

/**
 * Compares a learner's transcription with the reference transcription.
 * Returns separate spelling / capitalisation / punctuation accuracies plus an
 * itemised difference list for the feedback UI.
 */
export function compareTranscription(
  reference: string,
  submitted: string,
): TranscriptionComparison {
  if (submitted.trim().length === 0) {
    const refWords = words(reference);
    return {
      overall: 0,
      spelling: 0,
      capitalization: 1,
      punctuation: 1,
      missingWords: refWords,
      extraWords: [],
      differences: [
        {
          kind: "missing_word",
          explanation: KIND_EXPLANATIONS.missing_word,
          reference,
          actual: "",
        },
      ],
      corrected: reference,
    };
  }

  const refWords = words(reference);
  const userWords = words(submitted);
  const differences: TranscriptionDifference[] = [];
  const missingWords: string[] = [];
  const extraWords: string[] = [];

  // Align on the folded key so legitimate spelling variants count as equal.
  const ops = pairOps(
    alignIndices(
      refWords.map((word) => foldForComparison(stripPunctuation(word))),
      userWords.map((word) => foldForComparison(stripPunctuation(word))),
    ),
  );

  const refLetters = refWords.reduce((sum, word) => sum + lettersOf(word), 0);
  let spellingMatched = 0;
  let caseErrors = 0;

  const classifyCharDiff = (refWord: string, userWord: string) => {
    const refChars = Array.from(stripPunctuation(refWord));
    const userChars = Array.from(stripPunctuation(userWord));
    const charOps = pairOps(
      alignIndices(
        refChars.map((char) => foldForComparison(char)),
        userChars.map((char) => foldForComparison(char)),
      ),
    );

    for (const op of charOps) {
      if (op.type === "eq") {
        const refChar = refChars[op.ref];
        const userChar = userChars[op.user];
        spellingMatched += 1;
        if (refChar !== userChar && refChar.toLocaleLowerCase("de") === userChar.toLocaleLowerCase("de")) {
          caseErrors += 1;
          differences.push({
            kind: "case",
            explanation: KIND_EXPLANATIONS.case,
            reference: refChar,
            actual: userChar,
          });
        }
        continue;
      }
      if (op.type === "missing") {
        const refChar = refChars[op.ref];
        const kind: DifferenceKind = /\p{L}/u.test(refChar) ? "wrong_char" : "punctuation";
        differences.push({
          kind,
          explanation: KIND_EXPLANATIONS[kind],
          reference: refChar,
          actual: "",
        });
        continue;
      }
      if (op.type === "extra") {
        const userChar = userChars[op.user];
        const kind: DifferenceKind = /\p{L}/u.test(userChar) ? "wrong_char" : "punctuation";
        differences.push({
          kind,
          explanation: KIND_EXPLANATIONS[kind],
          reference: "",
          actual: userChar,
        });
        continue;
      }
      const refChar = refChars[op.ref];
      const userChar = userChars[op.user];
      const kind = classifySubstitution(refChar, userChar);
      if (!kind) {
        spellingMatched += 1; // accepted variant (e.g. Straße / Strasse)
        continue;
      }
      if (kind === "case") caseErrors += 1;
      if (kind === "punctuation") continue;
      differences.push({
        kind,
        explanation: KIND_EXPLANATIONS[kind],
        reference: refChar,
        actual: userChar,
      });
    }
  };

  for (const op of ops) {
    if (op.type === "missing") {
      const refWord = refWords[op.ref];
      missingWords.push(refWord);
      differences.push({
        kind: "missing_word",
        explanation: KIND_EXPLANATIONS.missing_word,
        reference: refWord,
        actual: "",
      });
      continue;
    }
    if (op.type === "extra") {
      const userWord = userWords[op.user];
      extraWords.push(userWord);
      differences.push({
        kind: "extra_word",
        explanation: KIND_EXPLANATIONS.extra_word,
        reference: "",
        actual: userWord,
      });
      continue;
    }

    const refWord = refWords[op.ref];
    const userWord = userWords[op.user];
    const cleanRef = stripPunctuation(refWord);
    const cleanUser = stripPunctuation(userWord);

    if (op.type === "sub") {
      classifyCharDiff(refWord, userWord);
      continue;
    }

    // Aligned pair: the folded forms match, so the spelling is acceptable.
    spellingMatched += lettersOf(refWord);
    if (cleanRef !== cleanUser && cleanRef.toLocaleLowerCase("de") === cleanUser.toLocaleLowerCase("de")) {
      caseErrors += 1;
      differences.push({
        kind: "case",
        explanation: KIND_EXPLANATIONS.case,
        reference: refWord,
        actual: userWord,
      });
    }
  }

  const spelling = refLetters > 0 ? Math.min(1, spellingMatched / refLetters) : 0;
  const capitalization =
    refLetters > 0 ? Math.max(0, 1 - caseErrors / refLetters) : 1;

  const refPunct = punctuationOf(reference);
  const userPunct = punctuationOf(submitted);
  let punctMatches = 0;
  const remaining = [...userPunct];
  for (const char of refPunct) {
    const index = remaining.indexOf(char);
    if (index >= 0) {
      punctMatches += 1;
      remaining.splice(index, 1);
      continue;
    }
    differences.push({
      kind: "punctuation",
      explanation: KIND_EXPLANATIONS.punctuation,
      reference: char,
      actual: "",
    });
  }
  for (const char of remaining) {
    differences.push({
      kind: "punctuation",
      explanation: KIND_EXPLANATIONS.punctuation,
      reference: "",
      actual: char,
    });
  }
  const punctuation =
    refPunct.length === 0 && userPunct.length === 0
      ? 1
      : (2 * punctMatches) / Math.max(1, refPunct.length + userPunct.length);

  const overall = 0.75 * spelling + 0.15 * capitalization + 0.10 * punctuation;

  return {
    overall: Math.round(overall * 1000) / 1000,
    spelling: Math.round(spelling * 1000) / 1000,
    capitalization: Math.round(capitalization * 1000) / 1000,
    punctuation: Math.round(punctuation * 1000) / 1000,
    missingWords,
    extraWords,
    differences,
    corrected: reference,
  };
}

/** Pass threshold used for the global exercise/mistake log (documented). */
export const PASS_ACCURACY = 0.7;

export function feedbackFor(comparison: TranscriptionComparison): {
  summary: string;
  tips: string[];
} {
  const tips: string[] = [];
  const kinds = new Set(comparison.differences.map((item) => item.kind));

  if (kinds.has("umlaut")) tips.push("Check the umlauts (ä, ö, ü) — they change the word.");
  if (kinds.has("sharp_s")) {
    tips.push("Use ß only where the reference does; ss and ß are not interchangeable everywhere.");
  }
  if (kinds.has("case")) tips.push("German nouns are capitalised — check your capital letters.");
  if (kinds.has("punctuation")) {
    tips.push("Punctuation differs — sentences need their periods and commas.");
  }
  if (kinds.has("missing_word")) tips.push("Some words from the recording are missing.");
  if (kinds.has("extra_word")) tips.push("Some words were added that are not in the recording.");
  if (kinds.has("wrong_char")) tips.push("Re-read the letters that differ from the reference.");
  if (kinds.has("word_boundary")) tips.push("Check where each word begins and ends.");
  if (tips.length === 0) tips.push("No spelling problems found — well done.");

  const percent = Math.round(comparison.overall * 100);
  const summary =
    percent >= 95
      ? "Very accurate transcription."
      : percent >= 75
        ? "Good transcription with a few spelling issues."
        : percent >= 50
          ? "Partial transcription — several words need attention."
          : "The transcription needs another attempt.";

  return { summary, tips };
}
