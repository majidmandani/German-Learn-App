import { createHash } from "node:crypto";
import {
  articleForGender,
  foldGerman,
  mapPos,
  normalizeHeadword,
  normalizeTranslation,
  usageLabelFromTags,
} from "./normalize";

/**
 * Parser for the kaikki.org (wiktextract) JSONL format produced from German
 * Wiktionary. Field mappings are taken directly from observed source records;
 * nothing is inferred that the source does not state.
 */

export interface ParsedExample {
  german: string;
  english: string | null;
  reference: string | null;
  position: number;
}

export interface ParsedTranslation {
  text: string;
  textNorm: string;
  position: number;
}

export interface ParsedSense {
  sourceSenseId: string | null;
  position: number;
  definition: string | null;
  tags: string[];
  usageLabel: string | null;
  examples: ParsedExample[];
  translations: ParsedTranslation[];
}

export interface ParsedRelationship {
  relationType: string;
  targetWord: string;
  /** Position of the sense this relation belongs to, or null for entry level. */
  sensePosition: number | null;
  position: number;
}

export interface ParsedEntry {
  sourceEntryId: string;
  headword: string;
  headwordNorm: string;
  headwordFolded: string;
  posRaw: string;
  partOfSpeech: string | null;
  cefrLevel: string | null;
  gender: string | null;
  article: string | null;
  plural: string | null;
  genitive: string | null;
  infinitive: string | null;
  auxiliaryVerb: string | null;
  pastParticiple: string | null;
  prateritum: string | null;
  separable: boolean | null;
  reflexive: boolean | null;
  comparative: string | null;
  superlative: string | null;
  ipa: string | null;
  syllables: string | null;
  stress: string | null;
  audioUrl: string | null;
  audioAttribution: string | null;
  senses: ParsedSense[];
  relationships: ParsedRelationship[];
  /** Surface forms from the source's inflection tables (already de-duplicated). */
  inflections: Array<{ form: string; tags: string[]; position: number }>;
  /** Non-fatal data problems, reported by the validation tooling. */
  problems: string[];
}

/** Rows that are template plumbing rather than real surface forms. */
function isTemplateArtifact(form: string, tags: string[], source: string | null): boolean {
  if (!form || form === "no-table-tags") return true;
  if (form.startsWith("de-")) return true;
  if (tags.includes("table-tags") || tags.includes("inflection-template")) return true;
  if (source === "inflection-template") return true;
  return false;
}

function parseInflections(
  entry: JsonObject,
  headword: string,
): Array<{ form: string; tags: string[]; position: number }> {
  const headFolded = foldGerman(headword);
  const seen = new Set<string>();
  const result: Array<{ form: string; tags: string[]; position: number }> = [];

  asArray(entry.forms).forEach((raw, index) => {
    const item = asObject(raw);
    if (!item) return;
    const form = asString(item.form);
    if (!form) return;
    const tags = asArray(item.tags)
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim());
    const source = asString(item.source);
    if (isTemplateArtifact(form, tags, source)) return;

    const folded = foldGerman(form);
    if (!folded || folded === headFolded) return; // identical to the headword
    if (seen.has(folded)) return;
    seen.add(folded);

    result.push({ form, tags, position: index });
  });

  return result;
}

export class DictionaryParseError extends Error {
  constructor(
    readonly lineNumber: number,
    message: string,
  ) {
    super(message);
    this.name = "DictionaryParseError";
  }
}

const RELATION_FIELDS: Array<[string, string]> = [
  ["synonyms", "synonym"],
  ["antonyms", "antonym"],
  ["related", "related"],
  ["derived", "family"],
  ["hyponyms", "hyponym"],
  ["hypernyms", "hypernym"],
  ["coordinate_terms", "coordinate"],
  ["meronyms", "meronym"],
  ["holonyms", "holonym"],
];

type JsonObject = Record<string, unknown>;

const asObject = (value: unknown): JsonObject | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : null;

const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : [];

const asString = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null;

const wordOf = (value: unknown): string | null => {
  const obj = asObject(value);
  return obj ? asString(obj.word) : typeof value === "string" ? value : null;
};

/** Stable identity for an entry: same word + pos + etymology + senses → same id. */
function sourceEntryIdOf(entry: JsonObject, senseIds: string[], line: number): string {
  const etymology = entry.etymology_number ?? "";
  const base = `${asString(entry.word) ?? ""}|${asString(entry.pos) ?? ""}|${etymology}|${senseIds.join(",")}`;
  const digest = createHash("sha1").update(base).digest("hex").slice(0, 24);
  // Entries with no sense ids at all need the line number to stay unique.
  return senseIds.length === 0 ? `${digest}-${line}` : digest;
}

function firstFormWith(
  forms: unknown[],
  predicate: (tags: string[], source: string | null) => boolean,
): string | null {
  for (const raw of forms) {
    const form = asObject(raw);
    if (!form) continue;
    const tags = asArray(form.tags).filter((t): t is string => typeof t === "string");
    const source = asString(form.source);
    if (predicate(tags, source)) {
      const value = asString(form.form);
      if (value && value !== "no-table-tags" && !value.startsWith("de-")) return value;
    }
  }
  return null;
}

function parseGender(entry: JsonObject): string | null {
  const templates = asArray(entry.head_templates);
  for (const raw of templates) {
    const template = asObject(raw);
    if (!template) continue;
    const name = asString(template.name) ?? "";
    if (!name.startsWith("de-noun")) continue;
    const args = asObject(template.args);
    const first = args ? asString(args["1"]) : null;
    if (first && /^[mfn]/.test(first)) return first[0];
  }
  // Fallback: the expansion reads e.g. "Haus n (strong, genitive Hauses, …)".
  for (const raw of templates) {
    const template = asObject(raw);
    const expansion = template ? asString(template.expansion) : null;
    const match = expansion?.match(/^\s*\S+\s+([mfn])\s*\(/);
    if (match) return match[1];
  }
  return null;
}

function parseIpa(entry: JsonObject): string | null {
  for (const raw of asArray(entry.sounds)) {
    const sound = asObject(raw);
    const ipa = sound ? asString(sound.ipa) : null;
    if (ipa) return ipa.replace(/^\//, "").replace(/\/$/, "").replace(/^\[/, "").replace(/\]$/, "");
  }
  return null;
}

function parseAudio(entry: JsonObject): { url: string | null; attribution: string | null } {
  for (const raw of asArray(entry.sounds)) {
    const sound = asObject(raw);
    if (!sound) continue;
    const url = asString(sound.mp3_url) ?? asString(sound.ogg_url);
    if (url) {
      const attribution = url.includes("upload.wikimedia.org")
        ? "Wikimedia Commons, via Wiktionary"
        : null;
      return { url, attribution };
    }
  }
  return { url: null, attribution: null };
}

function parseSyllables(entry: JsonObject): string | null {
  const hyphenations = asArray(entry.hyphenations);
  for (const raw of hyphenations) {
    const item = asObject(raw);
    const parts = item ? asArray(item.parts) : [];
    const words = parts.filter((p): p is string => typeof p === "string" && p.trim().length > 0);
    if (words.length > 0) return words.join("-");
  }
  return null;
}

function collectFlag(entry: JsonObject, senses: unknown[], needle: string): boolean | null {
  const haystacks: string[] = [];
  for (const cat of asArray(entry.categories)) {
    const obj = asObject(cat);
    const name = obj ? asString(obj.name) : null;
    if (name) haystacks.push(name);
  }
  for (const raw of senses) {
    const sense = asObject(raw);
    if (!sense) continue;
    for (const tag of asArray(sense.tags)) {
      if (typeof tag === "string") haystacks.push(tag);
    }
    for (const cat of asArray(sense.categories)) {
      const obj = asObject(cat);
      const name = obj ? asString(obj.name) : null;
      if (name) haystacks.push(name);
    }
  }
  for (const raw of asArray(entry.forms)) {
    const form = asObject(raw);
    if (!form) continue;
    for (const tag of asArray(form.tags)) {
      if (typeof tag === "string") haystacks.push(tag);
    }
  }
  const found = haystacks.some((text) => text.toLocaleLowerCase("en").includes(needle));
  return found ? true : null;
}

export function parseKaikkiEntry(raw: string, lineNumber: number): ParsedEntry {
  let entry: JsonObject;
  try {
    entry = JSON.parse(raw) as JsonObject;
  } catch (error) {
    throw new DictionaryParseError(lineNumber, `invalid JSON: ${(error as Error).message}`);
  }

  const headword = asString(entry.word);
  if (!headword) throw new DictionaryParseError(lineNumber, "missing headword");
  if (asString(entry.lang_code) !== "de" && asString(entry.lang) !== "German") {
    throw new DictionaryParseError(lineNumber, "entry is not German");
  }

  const posRaw = asString(entry.pos) ?? "";
  const rawSenses = asArray(entry.senses);
  const problems: string[] = [];
  if (!posRaw) problems.push("missing part of speech");
  if (rawSenses.length === 0) problems.push("no senses");

  const senses: ParsedSense[] = [];
  const senseIds: string[] = [];
  const examples: ParsedExample[][] = [];

  rawSenses.forEach((rawSense, index) => {
    const sense = asObject(rawSense);
    if (!sense) return;
    const sourceSenseId = asString(sense.id);
    if (sourceSenseId) senseIds.push(sourceSenseId);

    const glosses = asArray(sense.glosses)
      .filter((g): g is string => typeof g === "string" && g.trim().length > 0)
      .map((g) => g.trim());

    const tags = asArray(sense.tags)
      .filter((t): t is string => typeof t === "string")
      .map((t) => t.trim());

    const senseExamples: ParsedExample[] = [];
    asArray(sense.examples).forEach((rawExample, exampleIndex) => {
      const example = asObject(rawExample);
      if (!example) return;
      const german = asString(example.text);
      if (!german) return;
      senseExamples.push({
        german,
        english: asString(example.english) ?? asString(example.translation),
        reference: asString(example.ref),
        position: exampleIndex,
      });
    });
    examples.push(senseExamples);

    // `links` holds the source's English translation targets for this sense.
    const translations: ParsedTranslation[] = [];
    asArray(sense.links).forEach((rawLink, linkIndex) => {
      const link = asArray(rawLink);
      const text = link.length > 0 && typeof link[0] === "string" ? link[0].trim() : "";
      if (!text) return;
      translations.push({
        text,
        textNorm: normalizeTranslation(text),
        position: linkIndex,
      });
    });

    senses.push({
      sourceSenseId,
      position: index,
      definition: glosses.length > 0 ? glosses.join("; ") : null,
      tags,
      usageLabel: usageLabelFromTags(tags),
      examples: senseExamples,
      translations,
    });
  });

  const forms = asArray(entry.forms);
  const gender = posRaw === "noun" ? parseGender(entry) : null;
  const { url: audioUrl, attribution: audioAttribution } = parseAudio(entry);

  const relationships: ParsedRelationship[] = [];
  let relationIndex = 0;
  for (const [field, type] of RELATION_FIELDS) {
    for (const raw of asArray(entry[field])) {
      const word = wordOf(raw);
      if (!word || word === headword) continue;
      relationships.push({
        relationType: type,
        targetWord: word,
        sensePosition: null,
        position: relationIndex++,
      });
    }
  }
  senses.forEach((sense, senseIndex) => {
    const rawSense = asObject(rawSenses[senseIndex]);
    if (!rawSense) return;
    for (const [field, type] of RELATION_FIELDS) {
      for (const raw of asArray(rawSense[field])) {
        const word = wordOf(raw);
        if (!word || word === headword) continue;
        relationships.push({
          relationType: type,
          targetWord: word,
          sensePosition: senseIndex,
          position: relationIndex++,
        });
      }
    }
  });

  return {
    sourceEntryId: sourceEntryIdOf(entry, senseIds, lineNumber),
    headword,
    headwordNorm: normalizeHeadword(headword),
    headwordFolded: foldGerman(headword),
    posRaw,
    partOfSpeech: mapPos(posRaw),
    cefrLevel: null, // Wiktionary does not carry CEFR levels — left empty on purpose
    gender,
    article: articleForGender(gender),
    plural:
      posRaw === "noun"
        ? firstFormWith(forms, (tags) => tags.includes("plural") && !tags.includes("diminutive"))
        : null,
    genitive: posRaw === "noun" ? firstFormWith(forms, (tags) => tags.includes("genitive")) : null,
    infinitive: posRaw === "verb" ? firstFormWith(forms, (tags) => tags.includes("infinitive")) : null,
    auxiliaryVerb:
      posRaw === "verb" ? firstFormWith(forms, (tags) => tags.includes("auxiliary")) : null,
    pastParticiple:
      posRaw === "verb"
        ? firstFormWith(forms, (tags) => tags.includes("participle") && tags.includes("past"))
        : null,
    prateritum:
      posRaw === "verb"
        ? firstFormWith(
            forms,
            (tags) => tags.includes("past") && !tags.includes("participle"),
          )
        : null,
    separable: collectFlag(entry, rawSenses, "separable"),
    reflexive: collectFlag(entry, rawSenses, "reflexive"),
    comparative: posRaw === "adj" ? firstFormWith(forms, (tags) => tags.includes("comparative")) : null,
    superlative: posRaw === "adj" ? firstFormWith(forms, (tags) => tags.includes("superlative")) : null,
    ipa: parseIpa(entry),
    syllables: parseSyllables(entry),
    stress: null, // not stated structurally in the source — never inferred
    audioUrl,
    audioAttribution,
    senses,
    relationships,
    inflections: parseInflections(entry, headword),
    problems,
  };
}
