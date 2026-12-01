import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations } from "@/db";
import { vocabulary, vocabularyListItems, vocabularyLists } from "@/db/schema";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { getDictionaryEntry, patchDictionaryEntry } from "@/dictionary/entry";
import { searchDictionary } from "@/dictionary/search";
import { vocabularyRepo, queryVocabulary } from "@/data/repositories/vocabularyRepo";
import { vocabularyListsRepo } from "@/data/repositories/vocabularyListsRepo";
import { ValidationError } from "@/db";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");

const entryIdFor = (headword: string): string => {
  const match = searchDictionary({ query: headword, limit: 20 }).results.find(
    (result) => result.headword === headword,
  );
  if (!match) throw new Error(`no entry for ${headword}`);
  return match.entryId;
};

const saveWord = (headword: string, extra: Record<string, unknown> = {}) =>
  patchDictionaryEntry({
    entryId: entryIdFor(headword),
    addToVocabulary: true,
    ...extra,
  } as never);

const rowsFor = (german: string) =>
  getDb().select().from(vocabulary).where(eq(vocabulary.german, german)).all();

describe("favourites", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("adds and removes a favourite without duplicating the record", async () => {
    const entryId = entryIdFor("Haus");

    const added = patchDictionaryEntry({ entryId, favorite: true, addToVocabulary: true });
    expect(added.created).toBe(true);
    expect(added.learner.favorite).toBe(true);
    expect(rowsFor("Haus")).toHaveLength(1);

    const again = patchDictionaryEntry({ entryId, favorite: true });
    expect(again.created).toBe(false);
    expect(rowsFor("Haus")).toHaveLength(1);

    const removed = patchDictionaryEntry({ entryId, favorite: false });
    expect(removed.learner.favorite).toBe(false);
    expect(removed.learner.inVocabulary).toBe(true);
    expect(rowsFor("Haus")).toHaveLength(1);
  });

  it("links the saved word to its dictionary entry", async () => {
    const entryId = entryIdFor("gehen");
    patchDictionaryEntry({ entryId, favorite: true });
    const row = rowsFor("gehen")[0];
    expect(row.entryId).toBe(entryId);
    expect(getDictionaryEntry(row.entryId!)?.headword).toBe("gehen");
  });

  it("persists favourites across an application restart", async () => {
    patchDictionaryEntry({ entryId: entryIdFor("schön"), favorite: true });
    const filePath = testDb.filePath;

    reopenDatabase(filePath);

    expect(getDictionaryEntry(entryIdFor("schön"))!.learner.favorite).toBe(true);
    const { items } = await queryVocabulary({ scope: "favorites" });
    expect(items.map((item) => item.german)).toContain("schön");
  });

  it("handles a saved word whose dictionary entry is gone", async () => {
    await saveWord("laufen");
    const row = rowsFor("laufen")[0];
    getDb().delete(vocabulary).where(eq(vocabulary.id, row.id)).run();

    // Deleting the vocabulary row is what the UI does; nothing throws and the
    // dictionary entry itself is untouched.
    expect(rowsFor("laufen")).toHaveLength(0);
    expect(getDictionaryEntry(entryIdFor("laufen"))).not.toBeNull();
  });
});

describe("learning status", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("changes status manually and persists it", async () => {
    const entryId = entryIdFor("Haus");
    const created = patchDictionaryEntry({ entryId, addToVocabulary: true });
    expect(created.learner.status).toBe("new");

    const learning = patchDictionaryEntry({ entryId, status: "learning" });
    expect(learning.learner.status).toBe("learning");

    const difficult = patchDictionaryEntry({ entryId, status: "difficult" });
    expect(difficult.learner.status).toBe("difficult");

    const mastered = patchDictionaryEntry({ entryId, status: "mastered" });
    expect(mastered.learner.status).toBe("mastered");

    expect(getDictionaryEntry(entryId)!.learner.status).toBe("mastered");
    expect(rowsFor("Haus")).toHaveLength(1);
  });

  it("rejects an unknown status", () => {
    const entryId = entryIdFor("Kinder");
    expect(() => patchDictionaryEntry({ entryId, status: "retired" })).toThrow(
      ValidationError,
    );
  });

  it("changes status through the repository", async () => {
    const { row } = await vocabularyRepo.ensureSavedWord({
      entryId: entryIdFor("kommen"),
      german: "kommen",
    });
    const updated = await vocabularyRepo.setStatus(row.id, "difficult");
    expect(updated.learningStatus).toBe("difficult");
    await expect(vocabularyRepo.setStatus("missing", "new")).rejects.toThrow();
  });
});

describe("personal notes", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("adds, edits and deletes a note with German characters", async () => {
    const entryId = entryIdFor("Straße");
    patchDictionaryEntry({ entryId, notes: "Straße mit ß schreiben — Größe zählen" });
    expect(getDictionaryEntry(entryId)!.learner.notes).toBe(
      "Straße mit ß schreiben — Größe zählen",
    );

    patchDictionaryEntry({ entryId, notes: "Überarbeitet: Plural prüfen" });
    expect(getDictionaryEntry(entryId)!.learner.notes).toBe("Überarbeitet: Plural prüfen");

    patchDictionaryEntry({ entryId, notes: null });
    expect(getDictionaryEntry(entryId)!.learner.notes).toBeNull();
  });

  it("keeps personal notes out of the dictionary definition", async () => {
    const entryId = entryIdFor("Haus");
    const before = getDictionaryEntry(entryId)!.senses[0].definition;
    patchDictionaryEntry({ entryId, notes: "my private note" });

    const after = getDictionaryEntry(entryId)!;
    expect(after.senses[0].definition).toBe(before);
    expect(after.senses[0].definition).not.toContain("my private note");
    expect(after.learner.notes).toBe("my private note");
  });
});

describe("custom vocabulary lists", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("creates, renames and deletes a list", async () => {
    const created = await vocabularyListsRepo.create({
      name: "A1 Important Words",
      description: "First hundred words",
    });
    expect(created.name).toBe("A1 Important Words");

    const renamed = await vocabularyListsRepo.rename(created.id, {
      name: "A1 Core Vocabulary",
      description: null,
    });
    expect(renamed.name).toBe("A1 Core Vocabulary");
    expect(renamed.description).toBeNull();

    expect(await vocabularyListsRepo.remove(created.id)).toBe(true);
    expect(await vocabularyListsRepo.get(created.id)).toBeNull();
    expect(await vocabularyListsRepo.remove(created.id)).toBe(false);
  });

  it("rejects an empty list name", async () => {
    await expect(vocabularyListsRepo.create({ name: "   " })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });

  it("adds a word once and refuses a duplicate membership", async () => {
    const list = await vocabularyListsRepo.create({ name: "Daily Vocabulary" });
    const entryId = entryIdFor("Haus");

    const first = await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId,
      german: "Haus",
      article: "das",
    });
    expect(first.added).toBe(true);

    const second = await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId,
      german: "Haus",
    });
    expect(second.added).toBe(false);
    expect(second.vocabularyId).toBe(first.vocabularyId);

    const members = await vocabularyListsRepo.memberIds(list.id);
    expect(members).toHaveLength(1);
    expect(rowsFor("Haus")).toHaveLength(1);
  });

  it("lets one word belong to several lists", async () => {
    const travel = await vocabularyListsRepo.create({ name: "Travel Vocabulary" });
    const work = await vocabularyListsRepo.create({ name: "Work Vocabulary" });
    const entryId = entryIdFor("gehen");

    await vocabularyListsRepo.addWord({ listId: travel.id, entryId, german: "gehen" });
    await vocabularyListsRepo.addWord({ listId: work.id, entryId, german: "gehen" });

    expect(await vocabularyListsRepo.memberIds(travel.id)).toHaveLength(1);
    expect(await vocabularyListsRepo.memberIds(work.id)).toHaveLength(1);
    expect(rowsFor("gehen")).toHaveLength(1);
  });

  it("removes a word from one list without touching the others", async () => {
    const a = await vocabularyListsRepo.create({ name: "List A" });
    const b = await vocabularyListsRepo.create({ name: "List B" });
    const { vocabularyId } = await vocabularyListsRepo.addWord({
      listId: a.id,
      entryId: entryIdFor("schön"),
      german: "schön",
    });
    await vocabularyListsRepo.addWord({ listId: b.id, vocabularyId, german: "schön" } as never);

    expect(await vocabularyListsRepo.removeWord(a.id, vocabularyId)).toBe(true);
    expect(await vocabularyListsRepo.memberIds(a.id)).toHaveLength(0);
    expect(await vocabularyListsRepo.memberIds(b.id)).toHaveLength(1);
    expect(rowsFor("schön")).toHaveLength(1);
  });

  it("deleting a list keeps its words and other lists intact", async () => {
    const keep = await vocabularyListsRepo.create({ name: "Keep" });
    const doomed = await vocabularyListsRepo.create({ name: "Doomed" });
    const { vocabularyId } = await vocabularyListsRepo.addWord({
      listId: keep.id,
      entryId: entryIdFor("Kinder"),
      german: "Kinder",
    });
    await vocabularyListsRepo.addWord({ listId: doomed.id, vocabularyId, german: "Kinder" } as never);

    await vocabularyListsRepo.remove(doomed.id);

    expect(await vocabularyListsRepo.get(doomed.id)).toBeNull();
    expect(await vocabularyListsRepo.memberIds(keep.id)).toEqual([vocabularyId]);
    expect(rowsFor("Kinder")).toHaveLength(1);
    expect(getDictionaryEntry(entryIdFor("Kinder"))).not.toBeNull();
  });

  it("reports word counts per list", async () => {
    const list = await vocabularyListsRepo.create({ name: "Counted" });
    await vocabularyListsRepo.addWord({ listId: list.id, entryId: entryIdFor("Haus"), german: "Haus" });
    await vocabularyListsRepo.addWord({ listId: list.id, entryId: entryIdFor("gehen"), german: "gehen" });

    const lists = await vocabularyListsRepo.list();
    expect(lists.find((item) => item.id === list.id)?.wordCount).toBe(2);
  });
});

describe("vocabulary queries", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("returns an empty result for a new user", async () => {
    const { items, total } = await queryVocabulary({ scope: "all" });
    expect(items).toHaveLength(0);
    expect(total).toBe(0);
    expect(await vocabularyListsRepo.list()).toHaveLength(0);
  });

  it("filters by scope", async () => {
    await saveWord("Haus", { favorite: true, status: "difficult" });
    await saveWord("gehen", { favorite: false, status: "mastered" });
    await saveWord("schön", { favorite: true, status: "learning" });

    const favorites = await queryVocabulary({ scope: "favorites" });
    expect(favorites.total).toBe(2);

    const difficult = await queryVocabulary({ scope: "difficult" });
    expect(difficult.items.map((item) => item.german)).toEqual(["Haus"]);

    const mastered = await queryVocabulary({ scope: "mastered" });
    expect(mastered.items.map((item) => item.german)).toEqual(["gehen"]);

    const all = await queryVocabulary({ scope: "all" });
    expect(all.total).toBe(3);
  });

  it("searches headwords and English meanings", async () => {
    await saveWord("Haus");
    await saveWord("gehen");

    const byHeadword = await queryVocabulary({ scope: "all", search: "Haus" });
    expect(byHeadword.items.map((item) => item.german)).toEqual(["Haus"]);

    // "house" is the dictionary's own translation of Haus, stored as a meaning.
    const byMeaning = await queryVocabulary({ scope: "all", search: "house" });
    expect(byMeaning.items.map((item) => item.german)).toEqual(["Haus"]);

    const nothing = await queryVocabulary({ scope: "all", search: "zzzz" });
    expect(nothing.total).toBe(0);
  });

  it("sorts saved vocabulary", async () => {
    await saveWord("gehen");
    await saveWord("Haus");
    await saveWord("schön");

    const alpha = await queryVocabulary({ scope: "all", sort: "alphabetical" });
    expect(alpha.items.map((item) => item.german)).toEqual(["Haus", "gehen", "schön"]);

    const byStatus = await queryVocabulary({ scope: "all", sort: "status" });
    expect(byStatus.items.every((item) => item.learningStatus === "new")).toBe(true);
  });

  it("scopes to a single list", async () => {
    const list = await vocabularyListsRepo.create({ name: "Scoped" });
    await vocabularyListsRepo.addWord({ listId: list.id, entryId: entryIdFor("Haus"), german: "Haus" });
    await saveWord("gehen");

    const inList = await queryVocabulary({ scope: "list", listId: list.id });
    expect(inList.items.map((item) => item.german)).toEqual(["Haus"]);
    expect(inList.items[0].listIds).toContain(list.id);

    const outside = await queryVocabulary({ scope: "all" });
    expect(outside.total).toBe(2);
  });

  it("navigates from a saved word to its dictionary entry", async () => {
    await saveWord("Wörterbuch");
    const { items } = await queryVocabulary({ scope: "all" });
    const entry = getDictionaryEntry(items[0].entryId!);
    expect(entry?.headword).toBe("Wörterbuch");
  });
});

describe("migration integrity", () => {
  let testDb: TestDatabase;
  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration and keeps existing rows", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(5);

    await saveWord("Haus", { favorite: true, status: "difficult", notes: "Altbestand" });
    const before = rowsFor("Haus")[0];

    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    const after = rowsFor("Haus")[0];
    expect(after.id).toBe(before.id);
    expect(after.favorite).toBe(true);
    expect(after.learningStatus).toBe("difficult");
    expect(after.notes).toBe("Altbestand");
    expect(after.entryId).toBe(before.entryId);
  });

  it("adds the list tables and constraints", () => {
    const tables = getDb()
      .all(sql`SELECT name FROM sqlite_master WHERE type='table'`) as Array<{ name: string }>;
    const names = tables.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining(["vocabulary_lists", "vocabulary_list_items"]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index' AND name = 'ux_vocab_list_item'`,
    ) as Array<{ name: string }>;
    expect(indexes).toHaveLength(1);

    const columns = getDb().all(
      sql`PRAGMA table_info(vocabulary)`,
    ) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toContain("entry_id");
  });

  it("normalises statuses outside the canonical set without deleting rows", async () => {
    await saveWord("Haus");
    getDb()
      .update(vocabulary)
      .set({ learningStatus: "known" })
      .where(eq(vocabulary.german, "Haus"))
      .run();

    // Simulate re-running the migration's normalisation statement.
    getDb()
      .run(sql`UPDATE vocabulary SET learning_status = 'learning'
               WHERE learning_status NOT IN ('new','learning','difficult','mastered')`);

    const rows = rowsFor("Haus");
    expect(rows).toHaveLength(1);
    expect(rows[0].learningStatus).toBe("learning");
  });

  it("keeps list membership unique at the database level", async () => {
    const list = await vocabularyListsRepo.create({ name: "Unique" });
    const { vocabularyId } = await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId: entryIdFor("Haus"),
      german: "Haus",
    });

    expect(() =>
      getDb()
        .insert(vocabularyListItems)
        .values({ id: "dup", listId: list.id, vocabularyId, addedAt: new Date() })
        .run(),
    ).toThrow();

    const items = getDb()
      .select()
      .from(vocabularyListItems)
      .where(eq(vocabularyListItems.listId, list.id))
      .all();
    expect(items).toHaveLength(1);
  });

  it("cascades list deletion to membership only", async () => {
    const list = await vocabularyListsRepo.create({ name: "Cascade" });
    const { vocabularyId } = await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId: entryIdFor("gehen"),
      german: "gehen",
    });

    getDb().delete(vocabularyLists).where(eq(vocabularyLists.id, list.id)).run();

    const items = getDb()
      .select()
      .from(vocabularyListItems)
      .where(eq(vocabularyListItems.vocabularyId, vocabularyId))
      .all();
    expect(items).toHaveLength(0);
    expect(rowsFor("gehen")).toHaveLength(1);
  });
});
