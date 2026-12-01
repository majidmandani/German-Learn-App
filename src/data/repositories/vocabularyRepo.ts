import { and, asc, desc, eq, inArray, like, or, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  vocabulary,
  vocabularyExamples,
  vocabularyListItems,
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
/** Canonical learning statuses (Task 09). */
export const LEARNING_STATUSES = [
  "new",
  "learning",
  "difficult",
  "mastered",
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

  /** Exact headword lookup — used to prevent duplicate saved words. */
  async findByHeadword(german: string): Promise<VocabularyRow | null> {
    const normalized = requireString(german, "german", 200);
    const rows = await getDb()
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.german, normalized))
      .limit(1)
      .all();
    return rows[0] ?? null;
  },

  /** Lookup by the dictionary entry the word came from (preferred key). */
  async findByEntryId(entryId: string): Promise<VocabularyRow | null> {
    const normalized = requireString(entryId, "entryId", 64);
    const rows = await getDb()
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.entryId, normalized))
      .limit(1)
      .all();
    return rows[0] ?? null;
  },

  async findById(id: string): Promise<VocabularyRow | null> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(vocabulary)
      .where(eq(vocabulary.id, normalized))
      .limit(1)
      .all();
    return rows[0] ?? null;
  },

  /**
   * Returns the saved-word row for a dictionary entry, creating it if needed.
   * Keyed by entry id first and headword second, so saving the same word twice
   * never produces a duplicate record.
   */
  async ensureSavedWord(input: {
    entryId?: string | null;
    german: string;
    article?: string | null;
    wordType?: string | null;
    plural?: string | null;
    ipa?: string | null;
    source?: string | null;
    favorite?: boolean;
    notes?: string | null;
    /** English meanings copied from the dictionary when the row is created. */
    meanings?: string[];
  }): Promise<{ row: VocabularyRow; created: boolean }> {
    const german = requireString(input.german, "german", 200);
    const entryId = input.entryId ? requireString(input.entryId, "entryId", 64) : null;

    return withTransaction((db) => {
      const byEntry = entryId
        ? db
            .select()
            .from(vocabulary)
            .where(eq(vocabulary.entryId, entryId))
            .limit(1)
            .all()
        : [];
      const existing = byEntry[0]
        ? byEntry
        : db
            .select()
            .from(vocabulary)
            .where(eq(vocabulary.german, german))
            .limit(1)
            .all();

      if (existing[0]) {
        const patch: Partial<typeof vocabulary.$inferInsert> = { updatedAt: now() };
        if (input.favorite !== undefined) patch.favorite = input.favorite;
        if (input.notes !== undefined) patch.notes = input.notes;
        if (entryId && !existing[0].entryId) patch.entryId = entryId;
        if (Object.keys(patch).length > 1) {
          db.update(vocabulary).set(patch).where(eq(vocabulary.id, existing[0].id)).run();
          return {
            row: db
              .select()
              .from(vocabulary)
              .where(eq(vocabulary.id, existing[0].id))
              .limit(1)
              .all()[0],
            created: false,
          };
        }
        return { row: existing[0], created: false };
      }

      const id = newId();
      const timestamp = now();
      db.insert(vocabulary)
        .values({
          id,
          entryId,
          german,
          article: input.article ?? null,
          wordType: input.wordType ?? null,
          plural: input.plural ?? null,
          ipa: input.ipa ?? null,
          favorite: input.favorite ?? false,
          notes: input.notes ?? null,
          learningStatus: "new",
          source: input.source ?? null,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      const meanings = (input.meanings ?? [])
        .map((text, index) => ({
          id: newId(),
          vocabularyId: id,
          english: text.trim(),
          sortOrder: index,
        }))
        .filter((row) => row.english.length > 0);

      if (meanings.length > 0) {
        db.insert(vocabularyMeanings).values(meanings).run();
      }

      return {
        row: db
          .select()
          .from(vocabulary)
          .where(eq(vocabulary.id, id))
          .limit(1)
          .all()[0],
        created: true,
      };
    });
  },

  /** Manual learning-status change. Returns the updated row. */
  async setStatus(id: string, status: string): Promise<VocabularyRow> {
    const normalized = requireString(id, "id", 64);
    const next = requireEnum(status, "status", LEARNING_STATUSES);
    const existing = await vocabularyRepo.findById(normalized);
    if (!existing) throw new NotFoundError("vocabulary", normalized);

    getDb()
      .update(vocabulary)
      .set({ learningStatus: next, updatedAt: now() })
      .where(eq(vocabulary.id, normalized))
      .run();

    const updated = await vocabularyRepo.findById(normalized);
    return updated ?? existing;
  },
};

export type VocabularyScope = "all" | "favorites" | "difficult" | "mastered" | "list";

export interface VocabularyQuery {
  scope?: VocabularyScope;
  listId?: string;
  search?: string;
  sort?: "recent" | "alphabetical" | "oldest" | "status";
  limit?: number;
  offset?: number;
}

export interface VocabularySummary extends VocabularyRow {
  english: string | null;
  /** Ids of every list this word belongs to (membership, not just a count). */
  listIds: string[];
  listCount: number;
}

/**
 * Filtered / searched / sorted view used by the vocabulary manager.
 * Filtering happens in SQL; only the current page's meanings are loaded.
 */
async function querySaved(query: VocabularyQuery): Promise<{
  rows: VocabularyRow[];
  total: number;
}> {
  const db = getDb();
  const scope = query.scope ?? "all";
  const limit = requireLimit(query.limit, 50, 200);
  const offset = Math.max(0, query.offset ?? 0);
  const search = query.search ? sanitizeSearchTerm(query.search) : "";
  const pattern = search ? `%${search}%` : null;

  const conditions: Array<ReturnType<typeof and>> = [];

  if (scope === "favorites") conditions.push(eq(vocabulary.favorite, true));
  if (scope === "difficult") conditions.push(eq(vocabulary.learningStatus, "difficult"));
  if (scope === "mastered") conditions.push(eq(vocabulary.learningStatus, "mastered"));

  if (scope === "list") {
    const listId = requireString(query.listId, "listId", 64);
    const members = db
      .select({ vocabularyId: vocabularyListItems.vocabularyId })
      .from(vocabularyListItems)
      .where(eq(vocabularyListItems.listId, listId))
      .all();
    const memberIds = members.map((row) => row.vocabularyId);
    if (memberIds.length === 0) return { rows: [], total: 0 };
    conditions.push(inArray(vocabulary.id, memberIds));
  }

  // Search matches the headword OR any stored English meaning, and is ANDed
  // with the scope filters above.
  if (pattern) {
    const meaningIds = db
      .select({ vocabularyId: vocabularyMeanings.vocabularyId })
      .from(vocabularyMeanings)
      .where(like(vocabularyMeanings.english, pattern))
      .limit(500)
      .all()
      .map((row) => row.vocabularyId);

    const alternatives = [like(vocabulary.german, pattern)];
    if (meaningIds.length > 0) alternatives.push(inArray(vocabulary.id, meaningIds));
    conditions.push(or(...alternatives) as ReturnType<typeof and>);
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const total = db
    .select({ total: sql<number>`count(*)` })
    .from(vocabulary)
    .where(where)
    .all()[0].total;

  const order =
    query.sort === "alphabetical"
      ? asc(vocabulary.german)
      : query.sort === "oldest"
        ? asc(vocabulary.createdAt)
        : query.sort === "status"
          ? asc(vocabulary.learningStatus)
          : desc(vocabulary.updatedAt);

  const page = db
    .select()
    .from(vocabulary)
    .where(where)
    .orderBy(order)
    .limit(limit)
    .offset(offset)
    .all();

  return { rows: page as VocabularyRow[], total: Number(total) };
}

/** Public query used by the vocabulary management API. */
export async function queryVocabulary(
  query: VocabularyQuery,
): Promise<{ items: VocabularySummary[]; total: number }> {
  const { rows, total } = await querySaved(query);

  if (rows.length === 0) return { items: [], total };

  const ids = rows.map((row) => row.id);
  const meanings = getDb()
    .select({
      vocabularyId: vocabularyMeanings.vocabularyId,
      english: vocabularyMeanings.english,
      sortOrder: vocabularyMeanings.sortOrder,
    })
    .from(vocabularyMeanings)
    .where(inArray(vocabularyMeanings.vocabularyId, ids))
    .orderBy(asc(vocabularyMeanings.sortOrder))
    .all();

  const memberships = getDb()
    .select({
      vocabularyId: vocabularyListItems.vocabularyId,
      listId: vocabularyListItems.listId,
    })
    .from(vocabularyListItems)
    .where(inArray(vocabularyListItems.vocabularyId, ids))
    .all();

  const listsByVocabulary = new Map<string, string[]>();
  for (const row of memberships) {
    const list = listsByVocabulary.get(row.vocabularyId) ?? [];
    list.push(row.listId);
    listsByVocabulary.set(row.vocabularyId, list);
  }
  const meaningByVocabulary = new Map<string, string>();
  for (const row of meanings) {
    if (!meaningByVocabulary.has(row.vocabularyId)) {
      meaningByVocabulary.set(row.vocabularyId, row.english);
    }
  }

  const items = rows.map((row) => {
    const listIds = listsByVocabulary.get(row.id) ?? [];
    return {
      ...row,
      english: meaningByVocabulary.get(row.id) ?? null,
      listIds,
      listCount: listIds.length,
    };
  });

  return { items, total };
}
