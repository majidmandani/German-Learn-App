/**
 * Dictionary entry detail DTOs.
 *
 * Dependency-free so client components can import them without pulling the
 * database driver into the browser bundle (same rule as `searchTypes.ts`).
 */

export interface EntryExample {
  id: string;
  german: string;
  english: string | null;
  reference: string | null;
  senseId: string | null;
}

export interface EntrySense {
  id: string;
  position: number;
  definition: string | null;
  usageLabel: string | null;
  tags: string[];
  translations: string[];
  examples: EntryExample[];
}

export type RelationType =
  | "synonym"
  | "antonym"
  | "family"
  | "related"
  | "hyponym"
  | "hypernym"
  | "coordinate"
  | "meronym"
  | "holonym";

export interface EntryRelation {
  type: RelationType;
  targetWord: string;
  /** Present when the target lemma exists in the imported dataset. */
  targetEntryId: string | null;
  targetPartOfSpeech: string | null;
  targetArticle: string | null;
}

export interface InflectionRow {
  caseName: string;
  number: string;
  /** Gender (nouns/adjectives) or inflection class (adjectives). */
  variant: string | null;
  form: string;
}

export interface ConjugationGroup {
  /** e.g. "present", "past" — only labels the source actually provides. */
  tense: string;
  rows: Array<{ person: string; number: string; form: string }>;
}

export interface EntryGrammar {
  /** Verb conjugation, built only from source conjugation rows. */
  conjugation: ConjugationGroup[];
  /** Noun/adjective declension, built only from source declension rows. */
  declension: InflectionRow[];
  /** Raw surface forms count (diagnostic / "show all" affordance). */
  totalForms: number;
}

export interface EntrySource {
  name: string;
  license: string;
  attribution: string;
  url: string | null;
}

export interface EntryLearnerState {
  inVocabulary: boolean;
  favorite: boolean;
  notes: string | null;
  /** Current learning status, or null when the word is not saved yet. */
  status: LearningStatus | null;
}

export interface DictionaryEntryDetail {
  id: string;
  headword: string;
  article: string | null;
  gender: string | null;
  partOfSpeech: string | null;
  posRaw: string | null;
  cefrLevel: string | null;
  plural: string | null;
  genitive: string | null;
  infinitive: string | null;
  auxiliaryVerb: string | null;
  pastParticiple: string | null;
  prateritum: string | null;
  comparative: string | null;
  superlative: string | null;
  separable: boolean | null;
  reflexive: boolean | null;
  ipa: string | null;
  syllables: string | null;
  stress: string | null;
  audioUrl: string | null;
  audioAttribution: string | null;
  senses: EntrySense[];
  grammar: EntryGrammar;
  relations: EntryRelation[];
  source: EntrySource | null;
  learner: EntryLearnerState;
  /** True when the source supplied no English gloss for this entry. */
  hasTranslations: boolean;
}

export type LearningStatus = "new" | "learning" | "difficult" | "mastered";

export interface EntryPatchRequest {
  entryId: string;
  favorite?: boolean;
  notes?: string | null;
  addToVocabulary?: boolean;
  status?: LearningStatus;
}
