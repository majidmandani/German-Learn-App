/**
 * German-aware normalisation for dictionary storage and lookup.
 *
 * The original spelling is always kept (`headword`); normalisation only adds
 * derived columns so lookups can be case- and spelling-insensitive without
 * destroying the source form.
 *
 *   Straße → norm: "straße"   folded: "strasse"
 *   Strasse → norm: "strasse" folded: "strasse"
 * so the two forms resolve to each other while both remain distinct rows.
 */

/** Lowercased, whitespace-collapsed, umlauts and ß preserved. */
export function normalizeHeadword(raw: string): string {
  return collapseWhitespace(raw).toLocaleLowerCase("de");
}

/**
 * Aggressive fold used for cross-spelling matching:
 * ß→ss, ä→ae, ö→oe, ü→ue, everything else lowercased.
 */
export function foldGerman(raw: string): string {
  return normalizeHeadword(raw)
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ẞ/g, "ss");
}

/** Lowercased, whitespace-collapsed form of an English translation. */
export function normalizeTranslation(raw: string): string {
  return collapseWhitespace(raw).toLocaleLowerCase("en");
}

function collapseWhitespace(raw: string): string {
  return raw.normalize("NFC").replace(/\s+/g, " ").trim();
}

/** Kaikki part-of-speech code → internal vocabulary. */
const POS_MAP: Record<string, string> = {
  noun: "noun",
  verb: "verb",
  adj: "adjective",
  adv: "adverb",
  prep: "preposition",
  postp: "postposition",
  conj: "conjunction",
  pron: "pronoun",
  det: "determiner",
  num: "numeral",
  article: "article",
  intj: "interjection",
  particle: "particle",
  prefix: "prefix",
  suffix: "suffix",
  interfix: "interfix",
  phrase: "phrase",
  name: "proper_noun",
  symbol: "symbol",
  punct: "punctuation",
  contraction: "contraction",
  character: "character",
};

export function mapPos(raw: string | null | undefined): string | null {
  if (!raw) return null;
  return POS_MAP[raw] ?? null;
}

/** Wiktionary gender code → German article. */
const ARTICLE_BY_GENDER: Record<string, string> = {
  m: "der",
  f: "die",
  n: "das",
  c: "die",
};

export function articleForGender(gender: string | null): string | null {
  if (!gender) return null;
  return ARTICLE_BY_GENDER[gender] ?? null;
}

/**
 * Tags that describe *register or region* and may be surfaced as a usage
 * label. Grammatical tags (gender, case, tense, transitivity …) stay in the
 * `tags` column only — they are not usage labels.
 */
const USAGE_TAGS = new Set([
  "colloquial",
  "informal",
  "formal",
  "literary",
  "written",
  "spoken",
  "vulgar",
  "slang",
  "jargon",
  "archaic",
  "obsolete",
  "dated",
  "rare",
  "humorous",
  "ironic",
  "pejorative",
  "euphemistic",
  "diminutive",
  "augmentative",
  "regional",
  "dialect",
  "figurative",
  "literal",
  "technical",
  "medical",
  "legal",
  "military",
  "biblical",
  "austria",
  "switzerland",
  "germany",
  "north germany",
  "south germany",
]);

export function usageLabelFromTags(tags: readonly string[]): string | null {
  const usage = tags
    .map((tag) => tag.trim().toLocaleLowerCase("en"))
    .filter((tag) => USAGE_TAGS.has(tag));
  if (usage.length === 0) return null;
  return Array.from(new Set(usage)).join(", ");
}
