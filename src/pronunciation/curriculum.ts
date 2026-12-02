/**
 * German pronunciation curriculum, A1–C2.
 *
 * Structure only: which sounds/letters/distinctions are taught, at what level
 * and difficulty, and which reference keywords and dictionary headwords are
 * used to *source* content. IPA values here are **candidates** — the import
 * verifies each one against the fetched reference article and stores `null`
 * when it cannot be confirmed. Articulation fields are left empty unless a
 * source states them; nothing anatomical is invented.
 */

export type PronunciationKind = "letter" | "combination" | "distinction" | "difficulty";
export type PronunciationCategory = "letters" | "combinations" | "distinctions" | "difficulties";

export interface PronunciationEntryDef {
  slug: string;
  symbol: string;
  /** Candidate IPA — verified against the reference article at import time. */
  ipa?: string;
  /** Additional pronunciations when context changes the sound. */
  ipaVariants?: string[];
  syllables?: string;
  stress?: number;
  difficulty: 1 | 2 | 3 | 4 | 5;
  cefr: "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
  /** Keywords used to lift a sourced sentence out of the reference article. */
  keywords: string[];
  /** German dictionary headwords used for real example sentences and audio. */
  examples?: string[];
  regional?: string;
  /** Target of a pronunciation contrast (another entry slug). */
  contrastWith?: string;
  contrastNote?: string;
  related?: string[];
}

export interface PronunciationTopicDef {
  slug: string;
  category: PronunciationCategory;
  kind: PronunciationKind;
  name: string;
  level: "A1" | "A2" | "B1" | "B2" | "C1" | "C2";
  difficulty: 1 | 2 | 3 | 4 | 5;
  entries: PronunciationEntryDef[];
}

const letter = (
  symbol: string,
  ipa: string,
  extra: Partial<PronunciationEntryDef> = {},
): PronunciationEntryDef => ({
  slug: `letter-${symbol.toLocaleLowerCase("en")}`,
  symbol,
  ipa,
  difficulty: 1,
  cefr: "A1",
  keywords: ["alphabet", "letter", "name"],
  ...extra,
});

export const PRONUNCIATION_TOPICS: PronunciationTopicDef[] = [
  {
    slug: "letters-az",
    category: "letters",
    kind: "letter",
    name: "The German alphabet A–Z",
    level: "A1",
    difficulty: 1,
    entries: [
      letter("A", "aː"),
      letter("B", "beː"),
      letter("C", "tseː"),
      letter("D", "deː"),
      letter("E", "eː"),
      letter("F", "ɛf"),
      letter("G", "ɡeː"),
      letter("H", "haː"),
      letter("I", "iː"),
      letter("J", "jɔt"),
      letter("K", "kaː"),
      letter("L", "ɛl"),
      letter("M", "ɛm"),
      letter("N", "ɛn"),
      letter("O", "oː"),
      letter("P", "peː"),
      letter("Q", "kuː"),
      letter("R", "ɛʁ̩", { examples: ["Ratte"] }),
      letter("S", "ɛs"),
      letter("T", "teː"),
      letter("U", "uː"),
      letter("V", "faʊ", { examples: ["Vater"] }),
      letter("W", "veː", { examples: ["Wasser"] }),
      letter("X", "ɪks"),
      letter("Y", "ˈʏːltɐ", { examples: ["Yacht"] }),
      letter("Z", "t͡sɛt", { examples: ["Zeit"] }),
    ],
  },
  {
    slug: "letters-umlauts-eszett",
    category: "letters",
    kind: "letter",
    name: "Ä, Ö, Ü and ß",
    level: "A1",
    difficulty: 2,
    entries: [
      { slug: "letter-ae", symbol: "Ä", ipa: "ɛː", difficulty: 2, cefr: "A1", keywords: ["umlaut", "ä"], examples: ["Übung", "Käse"] },
      { slug: "letter-oe", symbol: "Ö", ipa: "øː", difficulty: 3, cefr: "A1", keywords: ["umlaut", "ö"], examples: ["schön", "böse"] },
      { slug: "letter-ue", symbol: "Ü", ipa: "yː", difficulty: 3, cefr: "A1", keywords: ["umlaut", "ü"], examples: ["Übung", "Tür"] },
      { slug: "letter-sz", symbol: "ß", ipa: "ɛsˈt͡sɛt", difficulty: 2, cefr: "A1", keywords: ["Eszett", "sharp s", "ß"], examples: ["Straße", "groß"] },
    ],
  },
  {
    slug: "combinations",
    category: "combinations",
    kind: "combination",
    name: "Letter combinations",
    level: "A1",
    difficulty: 2,
    entries: [
      { slug: "comb-ch", symbol: "ch", ipa: "ç", ipaVariants: ["x"], difficulty: 3, cefr: "A1", keywords: ["ich-laut", "ach-laut", "ch"], examples: ["ich", "Buch"], contrastWith: "dist-ch-lauts", contrastNote: "ch after e/i/ä/ö/ü vs after a/o/u" },
      { slug: "comb-sch", symbol: "sch", ipa: "ʃ", difficulty: 1, cefr: "A1", keywords: ["sch", "sound"], examples: ["Schule", "Fisch"] },
      { slug: "comb-sp", symbol: "sp", ipa: "ʃp", difficulty: 2, cefr: "A1", keywords: ["sp", "sound"], examples: ["Sprechen", "Spinne"] },
      { slug: "comb-st", symbol: "st", ipa: "ʃt", difficulty: 2, cefr: "A1", keywords: ["st", "sound"], examples: ["Stadt", "Straße"] },
      { slug: "comb-ei", symbol: "ei", ipa: "aɪ̯", difficulty: 1, cefr: "A1", keywords: ["diphthong", "ei"], examples: ["Haus", "Zeit"] },
      { slug: "comb-ie", symbol: "ie", ipa: "iː", difficulty: 2, cefr: "A1", keywords: ["long vowel", "ie"], examples: ["Lied", "viel"] },
      { slug: "comb-eu", symbol: "eu", ipa: "ɔɪ̯", difficulty: 3, cefr: "A2", keywords: ["diphthong", "eu"], examples: ["neu", "Freund"] },
      { slug: "comb-aeu", symbol: "äu", ipa: "ɔɪ̯", difficulty: 3, cefr: "A2", keywords: ["diphthong", "äu"], examples: ["Häuser", "Bäume"] },
      { slug: "comb-au", symbol: "au", ipa: "aʊ̯", difficulty: 1, cefr: "A1", keywords: ["diphthong", "au"], examples: ["Haus", "Frau"] },
      { slug: "comb-ng", symbol: "ng", ipa: "ŋ", difficulty: 2, cefr: "A2", keywords: ["ng", "nasal"], examples: ["fangen", "singen"] },
      { slug: "comb-nk", symbol: "nk", ipa: "ŋk", difficulty: 3, cefr: "A2", keywords: ["nk", "nasal"], examples: ["danke", "Bank"] },
      { slug: "comb-pf", symbol: "pf", ipa: "pf", difficulty: 3, cefr: "A2", keywords: ["pf", "affricate"], examples: ["Pferd", "Apfel"] },
      { slug: "comb-qu", symbol: "qu", ipa: "kv", difficulty: 2, cefr: "A1", keywords: ["qu", "sound"], examples: ["Quelle", "qualm"] },
      { slug: "comb-ck", symbol: "ck", ipa: "k", difficulty: 1, cefr: "A1", keywords: ["ck", "sound"], examples: ["Backen", "Decke"] },
      { slug: "comb-tz", symbol: "tz", ipa: "t͡s", difficulty: 3, cefr: "A2", keywords: ["tz", "affricate"], examples: ["Schatz", "Platz"] },
    ],
  },
  {
    slug: "distinctions",
    category: "distinctions",
    kind: "distinction",
    name: "Important pronunciation distinctions",
    level: "B1",
    difficulty: 4,
    entries: [
      { slug: "dist-ch-lauts", symbol: "ç / x", ipa: "ç", ipaVariants: ["x"], difficulty: 4, cefr: "B1", keywords: ["ich-laut", "ach-laut"], examples: ["ich", "Buch"], contrastWith: "comb-ch", contrastNote: "Ich-Laut after front vowels vs Ach-Laut after back vowels" },
      { slug: "dist-vowels-length", symbol: "ɪ / iː", ipa: "ɪ", ipaVariants: ["iː"], difficulty: 4, cefr: "B1", keywords: ["long vowel", "short vowel", "vowel length"], examples: ["Bin", "bien"] },
      { slug: "dist-umlaut", symbol: "umlaut", ipa: "yː", ipaVariants: ["øː", "ɛː"], difficulty: 4, cefr: "B1", keywords: ["umlaut"], examples: ["Übung", "schön", "Käse"] },
      { slug: "dist-voicing", symbol: "v/f · b/p · d/t · ɡ/k", ipa: "f", difficulty: 4, cefr: "B1", keywords: ["voiced", "voiceless"], examples: ["Vater", "Vater"], regional: "Standard German" },
      { slug: "dist-final-devoicing", symbol: "-t · -k · -p", ipa: "t", difficulty: 5, cefr: "B1", keywords: ["final devoicing", "devoicing"], examples: ["Tag", "lieb"] },
      { slug: "dist-r", symbol: "r", ipa: "ʁ", ipaVariants: ["ɐ", "r"], difficulty: 5, cefr: "B2", keywords: ["German r", "r sound"], examples: ["Raten", "Bruder"] },
      { slug: "dist-stress", symbol: "ˈ stress", ipa: "ˈ", difficulty: 4, cefr: "B1", keywords: ["word stress", "stress"], examples: ["Wörterbuch"] },
      { slug: "dist-syllables", symbol: "syllables", ipa: "ə", difficulty: 4, cefr: "B1", keywords: ["syllable", "schwa"], examples: ["Wasser", "Bitte"] },
    ],
  },
  {
    slug: "common-difficulties",
    category: "difficulties",
    kind: "difficulty",
    name: "Common pronunciation difficulties for learners",
    level: "C1",
    difficulty: 5,
    entries: [
      { slug: "diff-affricates", symbol: "t͡s · t͡ʃ", ipa: "t͡s", difficulty: 5, cefr: "C1", keywords: ["affricate"], examples: ["Zeit", "Kutsche"] },
      { slug: "diff-reduced-vowels", symbol: "ə · ɪ", ipa: "ə", difficulty: 5, cefr: "C1", keywords: ["reduced vowel", "schwa"], examples: ["bitte", "Handel"] },
      { slug: "diff-en-digraph", symbol: "ng vs nk", ipa: "ŋ", difficulty: 5, cefr: "C1", keywords: ["nasal", "ng"], examples: ["singen", "sinken"] },
    ],
  },
];
