import { asc, eq, inArray, like, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  vocabulary,
  vocabularyExamples,
  vocabularyMeanings,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import {
  newId,
  now,
  optionalBoolean,
  optionalString,
  requireEnum,
  requireLimit,
  requireString,
  sanitizeSearchTerm,
} from "./shared";

export const ARTICLES = ["der", "die", "das"] as const;
export const WORD_TYPES = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "preposition",
  "conjunction",
  "pronoun",
  "number",
  "other",
] as const;
export const LEARNING_STATUSES = [
  "new",
  "learning",
  "reviewing",
  "known",
  "suspended",
] as const;

export type Article = (typeof ARTICLES)[number];
export type WordType = (typeof WORD_TYPES)[number];
export type LearningStatus = (typeof LEARNING_STATUSES)[number];

export type VocabularyRow = typeof vocabulary.$inferSelect;
export type MeaningRow = typeof vocabularyMeanings.$inferSelect;
export type ExampleRow = typeof vocabularyExamples.$inferSelect;

/** A headword with all related rows loaded. */
export interface VocabularyRecord extends VocabularyRow {
  meanings: MeaningRow[];
  examples: ExampleRow[];
}

export interface CreateVocabularyInput {
  german: string;
  wordType?: string | null;
  article?: string | null;
  plural?: string | null;
  ipa?: string | null;
  favorite?: boolean;
  notes?: string | null;
  source?: string | null;
  learningStatus?: string;
  /** At least one English meaning is required. */
  meanings?: Array<{ english: string; partOfSpeech?: string | null }>;
  examples?: Array<{ german: string; english?: string | null }>;
}

const loadRecord = async (id: string): Promise<VocabularyRecord> => {
  const db = getDb();
  const rows = await db
    .select()
    .from(vocabulary)
    .where(eq(vocabulary.id, id))
    .limit(1);
  if (!rows[0]) throw new NotFoundError("vocabulary", id);

  const meanings = await db
    .select()
    .from(vocabularyMeanings)
    .where(eq(vocabularyMeanings.vocabularyId, id))
    .orderBy(asc(vocabularyMeanings.sortOrder));
  const examples = await db
    .select()
    .from(vocabularyExamples)
    .where(eq(vocabularyExamples.vocabularyId, id))
    .orderBy(asc(vocabularyExamples.sortOrder));

  return { ...rows[0], meanings, examples };
};

export const vocabularyRepo = {
  /**
   * Creates a headword with its meanings and examples in one transaction —
   * either all rows are stored or none are.
   */
  async create(input: CreateVocabularyInput): Promise<VocabularyRecord> {
    const german = requireString(input.german, "german", 200);
    const article = input.article
      ? requireEnum(input.article, "article", ARTICLES)
      : null;
    const wordType = optionalString(input.wordType, "wordType", 60);
    const plural = optionalString(input.plural, "plural", 200);
    const ipa = optionalString(input.ipa, "ipa", 200);
    const notes = optionalString(input.notes, "notes", 4000);
    const source = optionalString(input.source, "source", 300);
    const favorite = optionalBoolean(input.favorite, "favorite");
    const learningStatus = input.learningStatus
      ? requireEnum(input.learningStatus, "learningStatus", LEARNING_STATUSES)
      : ("new" as LearningStatus);

    const meanings = (input.meanings ?? []).map((meaning, index) => ({
      id: newId(),
      english: requireString(meaning.english, `meanings[${index}].english`, 500),
      partOfSpeech: optionalString(
        meaning.partOfSpeech,
        `meanings[${index}].partOfSpeech`,
        60,
      ),
      sortOrder: index,
    }));
    if (meanings.length === 0) {
      throw new ValidationError("at least one meaning is required");
    }

    const examples = (input.examples ?? []).map((example, index) => ({
      id: newId(),
      german: requireString(example.german, `examples[${index}].german`, 500),
      english: optionalString(example.english, `examples[${index}].english`, 500),
      sortOrder: index,
    }));

    const id = newId();
    const timestamp = now();

    withTransaction((db) => {
      db.insert(vocabulary)
        .values({
          id,
          german,
          wordType,
          article,
          plural,
          ipa,
          favorite,
          notes,
          source,
          learningStatus,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      db.insert(vocabularyMeanings)
        .values(meanings.map((meaning) => ({ ...meaning, vocabularyId: id })))
        .run();

      if (examples.length > 0) {
        db.insert(vocabularyExamples)
          .values(examples.map((example) => ({ ...example, vocabularyId: id })))
          .run();
      }
    });

    return loadRecord(id);
  },

  /** Null when the record does not exist (never throws for a missing id). */
  async getById(id: string): Promise<VocabularyRecord | null> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.id, normalized))
      .limit(1);
    if (!rows[0]) return null;
    return loadRecord(normalized);
  },

  async list(limit = 50, offset = 0): Promise<VocabularyRow[]> {
    const capped = requireLimit(limit, 50, 200);
    return getDb()
      .select()
      .from(vocabulary)
      .orderBy(asc(vocabulary.german))
      .limit(capped)
      .offset(Math.max(0, offset))
      .all();
  },

  /** Case-insensitive match on the German headword or any English meaning. */
  async search(term: string, limit = 25): Promise<VocabularyRow[]> {
    const clean = sanitizeSearchTerm(requireString(term, "term", 200));
    if (!clean) return [];
    const pattern = `%${clean}%`;
    const db = getDb();

    const byHeadword = await db
      .select({ id: vocabulary.id })
      .from(vocabulary)
      .where(like(vocabulary.german, pattern))
      .limit(200);
    const byMeaning = await db
      .select({ id: vocabularyMeanings.vocabularyId })
      .from(vocabularyMeanings)
      .where(like(vocabularyMeanings.english, pattern))
      .limit(200);

    const ids = Array.from(
      new Set([...byHeadword, ...byMeaning].map((row) => row.id)),
    );
    if (ids.length === 0) return [];

    return db
      .select()
      .from(vocabulary)
      .where(inArray(vocabulary.id, ids))
      .orderBy(asc(vocabulary.german))
      .limit(requireLimit(limit, 25, 100))
      .all();
  },

  /**
   * Updates the headword and, when supplied, replaces meanings and examples.
   * Throws `NotFoundError` for an unknown id.
   */
  async update(
    id: string,
    patch: Partial<CreateVocabularyInput>,
  ): Promise<VocabularyRecord> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.id, normalized))
      .limit(1);
    if (!rows[0]) throw new NotFoundError("vocabulary", normalized);

    const set: Partial<typeof vocabulary.$inferInsert> = { updatedAt: now() };
    if (patch.german !== undefined) set.german = requireString(patch.german, "german", 200);
    if (patch.article !== undefined) {
      set.article = patch.article
        ? requireEnum(patch.article, "article", ARTICLES)
        : null;
    }
    if (patch.wordType !== undefined) {
      set.wordType = patch.wordType
        ? requireEnum(patch.wordType, "wordType", WORD_TYPES)
        : null;
    }
    if (patch.plural !== undefined) set.plural = optionalString(patch.plural, "plural", 200);
    if (patch.ipa !== undefined) set.ipa = optionalString(patch.ipa, "ipa", 200);
    if (patch.notes !== undefined) set.notes = optionalString(patch.notes, "notes", 4000);
    if (patch.source !== undefined) set.source = optionalString(patch.source, "source", 300);
    if (patch.favorite !== undefined) set.favorite = optionalBoolean(patch.favorite, "favorite");
    if (patch.learningStatus !== undefined) {
      set.learningStatus = requireEnum(
        patch.learningStatus,
        "learningStatus",
        LEARNING_STATUSES,
      );
    }

    let meanings: Array<{ id: string; vocabularyId: string; english: string; partOfSpeech: string | null; sortOrder: number }> | null = null;
    if (patch.meanings !== undefined) {
      if (patch.meanings.length === 0) {
        throw new ValidationError("at least one meaning is required");
      }
      meanings = patch.meanings.map((meaning, index) => ({
        id: newId(),
        vocabularyId: normalized,
        english: requireString(meaning.english, `meanings[${index}].english`, 500),
        partOfSpeech: optionalString(meaning.partOfSpeech, `meanings[${index}].partOfSpeech`, 60),
        sortOrder: index,
      }));
    }

    withTransaction((db) => {
      db.update(vocabulary).set(set).where(eq(vocabulary.id, normalized)).run();
      if (meanings) {
        db.delete(vocabularyMeanings)
          .where(eq(vocabularyMeanings.vocabularyId, normalized))
          .run();
        db.insert(vocabularyMeanings).values(meanings).run();
      }
    });

    return loadRecord(normalized);
  },

  /** Returns true when a row was removed, false when it did not exist. */
  async remove(id: string): Promise<boolean> {
    const normalized = requireString(id, "id", 64);
    const result = getDb()
      .delete(vocabulary)
      .where(eq(vocabulary.id, normalized))
      .run();
    return Number(result.changes ?? 0) > 0;
  },

  async count(): Promise<number> {
    const rows = await getDb()
      .select({ total: sql<number>`count(*)` })
      .from(vocabulary)
      .all();
    return Number(rows[0]?.total ?? 0);
  },
};
