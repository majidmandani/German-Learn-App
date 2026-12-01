import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { vocabularyListItems, vocabularyLists } from "@/db/schema";
import { NotFoundError } from "@/db/errors";
import { newId, now, optionalString, requireString } from "./shared";
import { vocabularyRepo } from "./vocabularyRepo";

/**
 * Personal vocabulary lists.
 *
 * A list never owns dictionary data: membership is a many-to-many link to a
 * saved word, which in turn points at its dictionary entry. Deleting a list
 * therefore removes only the join rows — vocabulary and dictionary entries
 * survive, and words shared with other lists stay where they are.
 */

export type VocabularyListRow = typeof vocabularyLists.$inferSelect;

export interface VocabularyListSummary extends VocabularyListRow {
  wordCount: number;
}

const NAME_MAX = 80;
const DESCRIPTION_MAX = 400;

export const vocabularyListsRepo = {
  async create(input: {
    name: string;
    description?: string | null;
  }): Promise<VocabularyListRow> {
    const name = requireString(input.name, "name", NAME_MAX);
    const description = optionalString(input.description, "description", DESCRIPTION_MAX);
    const id = newId();
    const timestamp = now();

    getDb()
      .insert(vocabularyLists)
      .values({ id, name, description, createdAt: timestamp, updatedAt: timestamp })
      .run();

    const rows = await getDb()
      .select()
      .from(vocabularyLists)
      .where(eq(vocabularyLists.id, id))
      .limit(1)
      .all();
    return rows[0];
  },

  async rename(
    id: string,
    patch: { name?: string; description?: string | null },
  ): Promise<VocabularyListRow> {
    const normalized = requireString(id, "id", 64);
    const existing = await vocabularyListsRepo.get(normalized);
    if (!existing) throw new NotFoundError("vocabulary list", normalized);

    const set: Partial<typeof vocabularyLists.$inferInsert> = { updatedAt: now() };
    if (patch.name !== undefined) set.name = requireString(patch.name, "name", NAME_MAX);
    if (patch.description !== undefined) {
      set.description = optionalString(patch.description, "description", DESCRIPTION_MAX);
    }

    getDb()
      .update(vocabularyLists)
      .set(set)
      .where(eq(vocabularyLists.id, normalized))
      .run();

    const rows = await getDb()
      .select()
      .from(vocabularyLists)
      .where(eq(vocabularyLists.id, normalized))
      .limit(1)
      .all();
    return rows[0];
  },

  /** Deletes the list and its membership rows only. */
  async remove(id: string): Promise<boolean> {
    const normalized = requireString(id, "id", 64);
    const existing = await vocabularyListsRepo.get(normalized);
    if (!existing) return false;
    getDb().delete(vocabularyLists).where(eq(vocabularyLists.id, normalized)).run();
    return true;
  },

  async get(id: string): Promise<VocabularyListRow | null> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(vocabularyLists)
      .where(eq(vocabularyLists.id, normalized))
      .limit(1)
      .all();
    return rows[0] ?? null;
  },

  async list(): Promise<VocabularyListSummary[]> {
    const lists = getDb()
      .select()
      .from(vocabularyLists)
      .orderBy(asc(vocabularyLists.name))
      .all();

    const counts = getDb()
      .select({
        listId: vocabularyListItems.listId,
        total: sql<number>`count(*)`,
      })
      .from(vocabularyListItems)
      .groupBy(vocabularyListItems.listId)
      .all();
    const countByList = new Map(counts.map((row) => [row.listId, Number(row.total)]));

    return lists.map((list) => ({
      ...list,
      wordCount: countByList.get(list.id) ?? 0,
    }));
  },

  /**
   * Adds a saved word to a list. The word is created first if it does not
   * exist yet, so a list never holds a dangling reference. Duplicate membership
   * is rejected by the unique index rather than by a race-prone check.
   */
  async addWord(input: {
    listId: string;
    entryId?: string | null;
    german: string;
    article?: string | null;
    wordType?: string | null;
    plural?: string | null;
    ipa?: string | null;
  }): Promise<{ added: boolean; vocabularyId: string }> {
    const listId = requireString(input.listId, "listId", 64);
    const list = await vocabularyListsRepo.get(listId);
    if (!list) throw new NotFoundError("vocabulary list", listId);

    const { row } = await vocabularyRepo.ensureSavedWord({
      entryId: input.entryId,
      german: input.german,
      article: input.article,
      wordType: input.wordType,
      plural: input.plural,
      ipa: input.ipa,
      source: "dictionary",
    });

    const result = getDb()
      .insert(vocabularyListItems)
      .values({
        id: newId(),
        listId,
        vocabularyId: row.id,
        addedAt: now(),
      })
      .onConflictDoNothing()
      .run();

    return { added: Number(result.changes ?? 0) > 0, vocabularyId: row.id };
  },

  async removeWord(listId: string, vocabularyId: string): Promise<boolean> {
    const list = requireString(listId, "listId", 64);
    const word = requireString(vocabularyId, "vocabularyId", 64);
    const result = getDb()
      .delete(vocabularyListItems)
      .where(
        and(
          eq(vocabularyListItems.listId, list),
          eq(vocabularyListItems.vocabularyId, word),
        ),
      )
      .run();
    return Number(result.changes ?? 0) > 0;
  },

  /** Vocabulary ids that are members of a list (used for membership badges). */
  async memberIds(listId: string): Promise<string[]> {
    const normalized = requireString(listId, "listId", 64);
    return getDb()
      .select({ vocabularyId: vocabularyListItems.vocabularyId })
      .from(vocabularyListItems)
      .where(eq(vocabularyListItems.listId, normalized))
      .all()
      .map((row) => row.vocabularyId);
  },

  /** How many lists a word belongs to (for the "in N lists" indicator). */
  async listCountFor(vocabularyIds: string[]): Promise<Map<string, number>> {
    const counts = getDb()
      .select({
        vocabularyId: vocabularyListItems.vocabularyId,
        total: sql<number>`count(*)`,
      })
      .from(vocabularyListItems)
      .groupBy(vocabularyListItems.vocabularyId)
      .all();
    const map = new Map<string, number>();
    for (const row of counts) {
      if (vocabularyIds.includes(row.vocabularyId)) {
        map.set(row.vocabularyId, Number(row.total));
      }
    }
    return map;
  },
};
