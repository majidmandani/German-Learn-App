import { asc, eq, inArray } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  dictionaryEntries,
  dictionaryExamples,
  dictionaryRelationships,
  dictionarySenses,
  dictionarySources,
  dictionaryTranslations,
  dictionaryForms,
  vocabulary,
  vocabularyMeanings,
} from "@/db/schema";
import { ValidationError } from "@/db/errors";
import { foldGerman } from "./normalize";
import type {
  ConjugationGroup,
  DictionaryEntryDetail,
  EntryGrammar,
  EntryLearnerState,
  EntryRelation,
  EntrySense,
  InflectionRow,
  RelationType,
} from "./entryTypes";

/**
 * Dictionary entry detail loader.
 *
 * Reads only source-provided data: nothing is derived, inferred or generated.
 * Sections whose source data is absent come back empty and the UI hides them.
 */

const RELATION_LABELS: Record<string, RelationType> = {
  synonym: "synonym",
  antonym: "antonym",
  family: "family",
  related: "related",
  hyponym: "hyponym",
  hypernym: "hypernym",
  coordinate: "coordinate",
  meronym: "meronym",
  holonym: "holonym",
};

const PERSON_TAGS = ["first-person", "second-person", "third-person"] as const;
const NUMBER_TAGS = ["singular", "plural"] as const;
const TENSE_TAGS = ["present", "past", "future", "perfect", "imperfect"] as const;
const CASE_TAGS = [
  "nominative",
  "genitive",
  "dative",
  "accusative",
] as const;
const GENDER_TAGS = ["masculine", "feminine", "neuter"] as const;
const CLASS_TAGS = ["strong", "weak", "mixed"] as const;

interface RawForm {
  form: string;
  tags: string[];
}

function firstTag(tags: string[], candidates: readonly string[]): string | null {
  for (const candidate of candidates) {
    if (tags.includes(candidate)) return candidate;
  }
  return null;
}

/** Groups source conjugation rows into tense → person/number tables. */
export function buildConjugation(forms: readonly RawForm[]): ConjugationGroup[] {
  const groups = new Map<string, Map<string, string>>();

  for (const item of forms) {
    const person = firstTag(item.tags, PERSON_TAGS);
    const number = firstTag(item.tags, NUMBER_TAGS);
    if (!person || !number) continue;
    const tense = firstTag(item.tags, TENSE_TAGS);
    if (!tense) continue; // never label a form with a tense the source did not state

    const key = `${tense}|${item.tags.includes("subjunctive") ? "subjunctive" : "indicative"}`;
    const rows = groups.get(key) ?? new Map<string, string>();
    const rowKey = `${person} ${number}`;
    if (!rows.has(rowKey)) rows.set(rowKey, item.form);
    groups.set(key, rows);
  }

  const tenseOrder = new Map<string, number>(
    TENSE_TAGS.map((tag, index) => [tag, index]),
  );
  return Array.from(groups.entries())
    .map(([key, rows]) => {
      const [tense, mood] = key.split("|");
      return {
        tense: mood === "subjunctive" ? `${tense} (subjunctive)` : tense,
        rows: Array.from(rows.entries()).map(([personNumber, form]) => {
          const [person, number] = personNumber.split(" ");
          return { person, number, form };
        }),
      };
    })
    .sort(
      (a, b) =>
        (tenseOrder.get(a.tense.split(" ")[0]) ?? 99) -
        (tenseOrder.get(b.tense.split(" ")[0]) ?? 99),
    );
}

/** Builds noun/adjective declension rows from source declension tables. */
export function buildDeclension(forms: readonly RawForm[]): InflectionRow[] {
  const rows: InflectionRow[] = [];
  const seen = new Set<string>();

  for (const item of forms) {
    const caseName = firstTag(item.tags, CASE_TAGS);
    const number = firstTag(item.tags, NUMBER_TAGS);
    if (!caseName || !number) continue;

    const gender = firstTag(item.tags, GENDER_TAGS);
    const inflectionClass = firstTag(item.tags, CLASS_TAGS);
    const variant =
      gender ?? inflectionClass ?? (item.tags.includes("predicative") ? "predicative" : null);

    const key = `${caseName}|${number}|${variant ?? ""}|${item.form}`;
    if (seen.has(key)) continue;
    seen.add(key);

    rows.push({ caseName, number, variant, form: item.form });
  }

  const caseOrder = new Map<string, number>(
    CASE_TAGS.map((tag, index) => [tag, index]),
  );
  return rows.sort(
    (a, b) =>
      (caseOrder.get(a.caseName) ?? 9) - (caseOrder.get(b.caseName) ?? 9) ||
      a.number.localeCompare(b.number) ||
      (a.variant ?? "").localeCompare(b.variant ?? ""),
  );
}

function buildGrammar(
  partOfSpeech: string | null,
  forms: RawForm[],
): EntryGrammar {
  const wantsConjugation = partOfSpeech === "verb";
  const wantsDeclension =
    partOfSpeech === "noun" || partOfSpeech === "adjective" || partOfSpeech === "adverb";

  return {
    conjugation: wantsConjugation ? buildConjugation(forms) : [],
    declension: wantsDeclension ? buildDeclension(forms) : [],
    totalForms: forms.length,
  };
}

function loadRelations(entryId: string): EntryRelation[] {
  const db = getDb();
  const rows = db
    .select()
    .from(dictionaryRelationships)
    .where(eq(dictionaryRelationships.entryId, entryId))
    .all();

  if (rows.length === 0) return [];

  // Resolve target lemmas in one indexed pass so related words can show their
  // part of speech and be opened — without storing a second copy of the word.
  const targets = Array.from(new Set(rows.map((row) => foldGerman(row.targetWord))));
  const matches = targets.length
    ? db
        .select({
          id: dictionaryEntries.id,
          folded: dictionaryEntries.headwordFolded,
          partOfSpeech: dictionaryEntries.partOfSpeech,
          article: dictionaryEntries.article,
        })
        .from(dictionaryEntries)
        .where(inArray(dictionaryEntries.headwordFolded, targets))
        .all()
    : [];

  const byFolded = new Map(matches.map((row) => [row.folded, row]));

  return rows.map((row) => {
    const match = byFolded.get(foldGerman(row.targetWord));
    return {
      type: RELATION_LABELS[row.relationType] ?? "related",
      targetWord: row.targetWord,
      targetEntryId: row.targetEntryId ?? match?.id ?? null,
      targetPartOfSpeech: match?.partOfSpeech ?? null,
      targetArticle: match?.article ?? null,
    };
  });
}

function loadLearnerState(headword: string) {
  const rows = getDb()
    .select({
      id: vocabulary.id,
      favorite: vocabulary.favorite,
      notes: vocabulary.notes,
      learningStatus: vocabulary.learningStatus,
    })
    .from(vocabulary)
    .where(eq(vocabulary.german, headword))
    .limit(1)
    .all();

  if (rows.length === 0) {
    return { inVocabulary: false, favorite: false, notes: null, status: null };
  }
  return {
    inVocabulary: true,
    favorite: rows[0].favorite,
    notes: rows[0].notes,
    status: rows[0].learningStatus as EntryLearnerState["status"],
  };
}

/** Full entry for the detail view, or null when the id does not exist. */
export function getDictionaryEntry(id: string): DictionaryEntryDetail | null {
  const db = getDb();
  const entries = db
    .select()
    .from(dictionaryEntries)
    .where(eq(dictionaryEntries.id, id))
    .limit(1)
    .all();
  if (entries.length === 0) return null;
  const entry = entries[0];

  const senseRows = db
    .select()
    .from(dictionarySenses)
    .where(eq(dictionarySenses.entryId, entry.id))
    .orderBy(asc(dictionarySenses.position))
    .all();

  const senseIds = senseRows.map((sense) => sense.id);
  const translationRows = senseIds.length
    ? db
        .select()
        .from(dictionaryTranslations)
        .where(inArray(dictionaryTranslations.senseId, senseIds))
        .orderBy(asc(dictionaryTranslations.position))
        .all()
    : [];

  const exampleRows = db
    .select()
    .from(dictionaryExamples)
    .where(eq(dictionaryExamples.entryId, entry.id))
    .orderBy(asc(dictionaryExamples.position))
    .all();

  const translationsBySense = new Map<string, string[]>();
  for (const row of translationRows) {
    const list = translationsBySense.get(row.senseId) ?? [];
    list.push(row.text);
    translationsBySense.set(row.senseId, list);
  }

  const senses: EntrySense[] = senseRows.map((sense) => ({
    id: sense.id,
    position: sense.position,
    definition: sense.definition,
    usageLabel: sense.usageLabel,
    tags: parseTags(sense.tags),
    translations: translationsBySense.get(sense.id) ?? [],
    examples: exampleRows
      .filter((example) => example.senseId === sense.id)
      .map((example) => ({
        id: example.id,
        german: example.german,
        english: example.english,
        reference: example.reference,
        senseId: example.senseId,
      })),
  }));

  // Inflection tables are only needed for word types that have them.
  const needsForms =
    entry.partOfSpeech === "verb" ||
    entry.partOfSpeech === "noun" ||
    entry.partOfSpeech === "adjective" ||
    entry.partOfSpeech === "adverb";
  const formRows = needsForms
    ? db
        .select({ form: dictionaryForms.form, tags: dictionaryForms.tags })
        .from(dictionaryForms)
        .where(eq(dictionaryForms.entryId, entry.id))
        .orderBy(asc(dictionaryForms.position))
        .all()
    : [];
  const forms: RawForm[] = formRows.map((row) => ({
    form: row.form,
    tags: parseTags(row.tags),
  }));

  const sourceRows = db
    .select()
    .from(dictionarySources)
    .where(eq(dictionarySources.id, entry.sourceId))
    .limit(1)
    .all();

  return {
    id: entry.id,
    headword: entry.headword,
    article: entry.article,
    gender: entry.gender,
    partOfSpeech: entry.partOfSpeech,
    posRaw: entry.posRaw,
    cefrLevel: entry.cefrLevel,
    plural: entry.plural,
    genitive: entry.genitive,
    infinitive: entry.infinitive,
    auxiliaryVerb: entry.auxiliaryVerb,
    pastParticiple: entry.pastParticiple,
    prateritum: entry.prateritum,
    comparative: entry.comparative,
    superlative: entry.superlative,
    separable: entry.separable,
    reflexive: entry.reflexive,
    ipa: entry.ipa,
    syllables: entry.syllables,
    stress: entry.stress,
    audioUrl: entry.audioUrl,
    audioAttribution: entry.audioAttribution,
    senses,
    grammar: buildGrammar(entry.partOfSpeech, forms),
    relations: loadRelations(entry.id),
    source:
      sourceRows.length > 0
        ? {
            name: sourceRows[0].name,
            license: sourceRows[0].license,
            attribution: sourceRows[0].attribution,
            url: sourceRows[0].url,
          }
        : null,
    learner: loadLearnerState(entry.headword),
    hasTranslations: translationRows.length > 0,
  };
}

function parseTags(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((tag): tag is string => typeof tag === "string")
      : [];
  } catch {
    return [];
  }
}

export interface EntryPatchResult {
  learner: {
    inVocabulary: boolean;
    favorite: boolean;
    notes: string | null;
    status: string | null;
  };
  created: boolean;
}

export interface EntryPatchInput {
  entryId: string;
  favorite?: boolean;
  notes?: string | null;
  addToVocabulary?: boolean;
  status?: string;
}

const STATUS_VALUES = ["new", "learning", "difficult", "mastered"] as const;

/**
 * Stores the learner's own annotations for a headword in the `vocabulary`
 * table (Task 05) — deliberately separate from the licensed dictionary rows.
 * Keyed by dictionary entry first (headword as fallback for legacy rows), so
 * saving the same word twice never creates a duplicate record.
 */
export function patchDictionaryEntry(input: EntryPatchInput): EntryPatchResult {
  const entry = getDictionaryEntry(input.entryId);
  if (!entry) throw new ValidationError("entry not found");

  if (
    input.status !== undefined &&
    !(STATUS_VALUES as readonly string[]).includes(input.status)
  ) {
    throw new ValidationError(`status must be one of: ${STATUS_VALUES.join(", ")}`);
  }

  const shouldCreate =
    input.addToVocabulary === true ||
    input.favorite === true ||
    input.status !== undefined ||
    (input.notes !== undefined && input.notes !== null && input.notes !== "");

  return withTransaction(() => {
    const db = getDb();
    const byEntry = db
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.entryId, entry.id))
      .limit(1)
      .all();
    const existing =
      byEntry.length > 0
        ? byEntry
        : db
            .select()
            .from(vocabulary)
            .where(eq(vocabulary.german, entry.headword))
            .limit(1)
            .all();

    if (existing.length === 0) {
      if (!shouldCreate) {
        return {
          learner: {
            inVocabulary: false,
            favorite: false,
            notes: null,
            status: null,
          },
          created: false,
        };
      }

      const rowId = crypto.randomUUID();
      db.insert(vocabulary)
        .values({
          id: rowId,
          entryId: entry.id,
          german: entry.headword,
          article: entry.article,
          wordType: entry.partOfSpeech,
          plural: entry.plural,
          ipa: entry.ipa,
          favorite: input.favorite ?? false,
          notes: input.notes ?? null,
          learningStatus: input.status ?? "new",
          source: "dictionary",
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .run();

      // Meanings come from the dictionary's own translations — never invented.
      const meanings = entry.senses
        .flatMap((sense) => sense.translations)
        .slice(0, 3);

      if (meanings.length > 0) {
        db.insert(vocabularyMeanings)
          .values(
            meanings.map((text, index) => ({
              id: crypto.randomUUID(),
              vocabularyId: rowId,
              english: text,
              sortOrder: index,
            })),
          )
          .run();
      }

      return {
        learner: {
          inVocabulary: true,
          favorite: input.favorite ?? false,
          notes: input.notes ?? null,
          status: input.status ?? "new",
        },
        created: true,
      };
    }

    const current = existing[0];
    const patch: Partial<typeof vocabulary.$inferInsert> = { updatedAt: new Date() };
    if (input.favorite !== undefined) patch.favorite = input.favorite;
    if (input.notes !== undefined) patch.notes = input.notes;
    if (input.status !== undefined) patch.learningStatus = input.status;
    if (!current.entryId) patch.entryId = entry.id;

    db.update(vocabulary).set(patch).where(eq(vocabulary.id, current.id)).run();

    return {
      learner: {
        inVocabulary: true,
        favorite: input.favorite ?? current.favorite,
        notes: input.notes !== undefined ? input.notes : current.notes,
        status: input.status ?? current.learningStatus,
      },
      created: false,
    };
  });
}


