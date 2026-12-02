/**
 * Question sourcing for the Q&A section.
 *
 * Questions are **real German questions already in the imported dictionary**
 * (headwords ending in "?"), with their English glosses used as accepted-answer
 * criteria — nothing is written here and no answer key is invented: the
 * evaluator judges relevance and grammar, not reproduction of one sentence.
 *
 * Topic routing and the CEFR band are *curriculum* metadata derived
 * deterministically from the source text (keyword match and question length),
 * recorded as such rather than claimed to come from the source.
 */

export interface QaTopic {
  slug: string;
  name: string;
  description: string;
  keywords: string[];
}

export const QA_TOPICS: QaTopic[] = [
  { slug: "everyday", name: "Everyday conversations", description: "Small talk and daily exchanges.", keywords: ["hallo", "guten tag", "wie geht", "danke", "tschüss", "servus", "grüß"] },
  { slug: "personal", name: "Personal information", description: "Who you are and where you come from.", keywords: ["name", "woher", "wohn", "alt", "beruf", "familie", "geschwister", "land"] },
  { slug: "work-education", name: "Work and education", description: "Jobs, study and daily work.", keywords: ["arbeit", "job", "schule", "studier", "uni", "kurs", "büro", "chef", "ausbildung"] },
  { slug: "travel-directions", name: "Travel and directions", description: "Getting around and finding places.", keywords: ["bahnhof", "flughafen", "straße", "wie komme", "wo ist", "hotel", "zug", "bus", "richtung"] },
  { slug: "shopping-services", name: "Shopping and services", description: "Buying, prices and services.", keywords: ["preis", "kosten", "kostet", "euro", "kaufen", "zahlen", "rechnung", "größe", "kasse"] },
  { slug: "opinions", name: "Opinions and preferences", description: "What you think and prefer.", keywords: ["meinung", "findest", "glaubst", "lieber", "besser", "schlimm", "gut", "schlecht"] },
  { slug: "past-experiences", name: "Past experiences", description: "What has happened to you.", keywords: ["gestern", "letzt", "früher", "erleb", "urlaub", "mal"] },
  { slug: "future-plans", name: "Future plans", description: "What you intend to do.", keywords: ["morgen", "nächste", "planst", "vorhast", "werden", "zukunft"] },
  { slug: "social", name: "Social situations", description: "Meeting and hosting people.", keywords: ["party", "freund", "besuch", "einlad", "kennengelernt", "feier"] },
  { slug: "workplace", name: "Workplace communication", description: "Colleagues and office life.", keywords: ["kollege", "besprechung", "termin", "projekt", "abteilung", "chef"] },
  { slug: "discussion", name: "Advanced discussion", description: "Arguing a position in depth.", keywords: ["warum", "begründ", "meiner meinung nach", "stimme", "argument", "deshalb", "trotzdem"] },
];

/** Maps a question (lower-cased German text + English gloss) to a topic. */
export function routeTopic(question: string, english: string[]): QaTopic {
  const haystack = `${question} ${english.join(" ")}`.toLocaleLowerCase("de");
  for (const topic of QA_TOPICS) {
    if (topic.keywords.some((keyword) => haystack.includes(keyword))) return topic;
  }
  return QA_TOPICS[0];
}

/**
 * CEFR band derived from question length (documented curriculum rule, not a
 * claim made by the source): 1–3 words A1, 4–6 A2, 7–9 B1, 10–13 B2, 14+ C1.
 * C2 questions would need argumentative content the dataset does not carry.
 */
export function cefrForWordCount(count: number): "A1" | "A2" | "B1" | "B2" | "C1" {
  if (count <= 3) return "A1";
  if (count <= 6) return "A2";
  if (count <= 9) return "B1";
  if (count <= 13) return "B2";
  return "C1";
}

export const wordCountOf = (text: string): number =>
  text.trim().split(/\s+/).filter(Boolean).length;

/** True for a genuine German question from the source dataset. */
export function isQuestion(headword: string): boolean {
  const trimmed = headword.trim();
  if (!trimmed.endsWith("?")) return false;
  if (trimmed.length < 4) return false;
  // Real questions have at least two words and start with a letter.
  return /^\p{L}/u.test(trimmed) && trimmed.split(/\s+/).length >= 2;
}

/**
 * The source's definition lists are not consistent: some blocks are
 * `; English : German`, others `; German : English`. This picks the German side
 * by scoring both candidates — a language-detection heuristic over the source,
 * not a translation or a rewrite.
 */
export function pickGermanSide(left: string, right: string): { german: string; english: string } {
  const score = (text: string): number => {
    const lower = ` ${text.toLocaleLowerCase("de")} `;
    let value = 0;
    if (/[äöüßÄÖÜ]/.test(text)) value += 2;
    for (const word of [
      "sie", "ich", "du", "wir", "ihr", "ist", "sind", "der", "die", "das",
      "ein", "eine", "nicht", "mit", "auf", "für", "zu", "gern", "habe",
      "haben", "wird", "werden", "mich", "mir", "sich", "auch", "und",
    ]) {
      if (lower.includes(` ${word} `)) value += 1;
    }
    for (const word of [" the ", " you ", " your ", " are ", " please ", " does ", " with "]) {
      if (lower.includes(word)) value -= 1;
    }
    return value;
  };

  return score(left) >= score(right)
    ? { german: left, english: right }
    : { german: right, english: left };
}

const W_WORDS =
  /^(wohin|woher|wieso|weshalb|wie viel|wie alt|wie lange|warum|wann|welcher|welche|welches|was|wer|wem|wessen|wie|wo)\b/i;

/** Structural question class — derived from the question word, not invented. */
export function questionType(question: string): "w-question" | "yes/no question" {
  const firstWord = question.trim().split(/\s+/)[0] ?? "";
  return W_WORDS.test(firstWord) ? "w-question" : "yes/no question";
}

/**
 * Accepted-answer **criteria** for a question.
 *
 * These describe what a good answer must contain; they are structural rules
 * derived from the question word, not a model answer, so no answer key is
 * fabricated and no single sentence is required.
 */
export function answerCriteria(question: string): string[] {
  const q = question.trim().toLocaleLowerCase("de");
  const rules: Array<[RegExp, string]> = [
    [/^(wie viel|was kostet|wie teuer)/, "states a price or amount"],
    [/^(warum|wieso|weshalb)/, "gives a reason or cause"],
    [/^wann/, "mentions a time"],
    [/^(wohin|woher|wo)/, "mentions a place or direction"],
    [/^(wer|wem|wessen)/, "names a person"],
    [/^(welcher|welche|welches)/, "identifies one option"],
    [/^wie/, "describes a manner, state or degree"],
    [/^was/, "names a thing or fact"],
    [
      /^(kann|können|darf|dürfen|soll|sollen|möchte|will|haben|hast|hat|ist|sind|seid|bin|bist|esse|essen|trinkst|trinken)\b/,
      "answers yes or no and adds a supporting detail",
    ],
  ];

  for (const [pattern, criterion] of rules) {
    if (pattern.test(q)) {
      return [criterion, "answers in complete, natural German sentences"];
    }
  }
  return ["answers the question directly in complete German sentences"];
}
