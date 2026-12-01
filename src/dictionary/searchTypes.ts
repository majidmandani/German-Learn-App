/**
 * Search DTOs.
 *
 * Kept in a dependency-free module so the client bundle can import the types
 * without dragging the database driver into the browser.
 */

export type MatchKind =
  | "headword"
  | "inflection"
  | "translation"
  | "prefix"
  | "partial";

export interface SearchResultSense {
  id: string;
  position: number;
  definition: string | null;
  usageLabel: string | null;
  translations: string[];
  examples: Array<{ german: string; english: string | null }>;
}

export interface SearchResult {
  entryId: string;
  headword: string;
  article: string | null;
  partOfSpeech: string | null;
  gender: string | null;
  plural: string | null;
  genitive: string | null;
  infinitive: string | null;
  auxiliaryVerb: string | null;
  pastParticiple: string | null;
  prateritum: string | null;
  comparative: string | null;
  superlative: string | null;
  ipa: string | null;
  syllables: string | null;
  rank: number;
  matchedVia: MatchKind;
  /** The inflected surface form that matched, when `matchedVia` is inflection. */
  matchedForm: string | null;
  senses: SearchResultSense[];
}

export interface SearchResponse {
  /** Original text as typed, preserved for display. */
  searchedForm: string;
  /** Normalised form actually used for matching. */
  normalized: string;
  results: SearchResult[];
  hasMore: boolean;
  tier: "exact-prefix" | "contains";
  tookMs: number;
}

export interface Suggestion {
  type: "de" | "en";
  text: string;
  article?: string | null;
  partOfSpeech?: string | null;
}
