import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { NotFoundError, ValidationError } from "@/db";
import { exerciseRepo } from "@/data/repositories/exerciseRepo";
import { progressRepo } from "@/data/repositories/progressRepo";
import { settingsRepo, SETTINGS_KEYS } from "@/data/repositories/settingsRepo";
import { textbookRepo } from "@/data/repositories/textbookRepo";
import { vocabularyRepo } from "@/data/repositories/vocabularyRepo";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

describe("settings repository", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("returns null for a key that was never set", async () => {
    expect(await settingsRepo.get(SETTINGS_KEYS.appTheme)).toBeNull();
  });

  it("creates and updates a value", async () => {
    await settingsRepo.set(SETTINGS_KEYS.appTheme, "dark");
    await settingsRepo.set(SETTINGS_KEYS.appTheme, "darker");
    expect(await settingsRepo.get(SETTINGS_KEYS.appTheme)).toBe("darker");
  });

  it("stores structured values as JSON", async () => {
    await settingsRepo.set("audio", { volume: 0.8, autoPlay: false });
    expect(await settingsRepo.get("audio")).toEqual({ volume: 0.8, autoPlay: false });
  });

  it("removes a key and reports whether it existed", async () => {
    await settingsRepo.set(SETTINGS_KEYS.aiProvider, "openai");
    expect(await settingsRepo.remove(SETTINGS_KEYS.aiProvider)).toBe(true);
    expect(await settingsRepo.remove(SETTINGS_KEYS.aiProvider)).toBe(false);
    expect(await settingsRepo.get(SETTINGS_KEYS.aiProvider)).toBeNull();
  });

  it("rejects invalid keys", async () => {
    await expect(settingsRepo.set("", "value")).rejects.toBeInstanceOf(ValidationError);
    await expect(settingsRepo.get("   ")).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("vocabulary repository", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("creates a headword with meanings and examples together", async () => {
    const record = await vocabularyRepo.create({
      german: "Haus",
      article: "das",
      wordType: "noun",
      plural: "Häuser",
      ipa: "haʊs",
      meanings: [{ english: "house" }, { english: "building" }],
      examples: [{ german: "Das Haus ist groß.", english: "The house is big." }],
    });

    expect(record.german).toBe("Haus");
    expect(record.meanings).toHaveLength(2);
    expect(record.meanings[0].english).toBe("house");
    expect(record.examples).toHaveLength(1);
    expect(record.learningStatus).toBe("new");
    expect(record.favorite).toBe(false);
  });

  it("returns null for a missing record", async () => {
    expect(await vocabularyRepo.getById("does-not-exist")).toBeNull();
  });

  it("updates the headword and replaces meanings", async () => {
    const created = await vocabularyRepo.create({
      german: "Stuhl",
      meanings: [{ english: "chair" }],
    });

    const updated = await vocabularyRepo.update(created.id, {
      german: "der Stuhl",
      meanings: [{ english: "chair" }, { english: "seat" }],
      favorite: true,
    });

    expect(updated.german).toBe("der Stuhl");
    expect(updated.favorite).toBe(true);
    expect(updated.meanings).toHaveLength(2);
  });

  it("throws NotFoundError when updating an unknown record", async () => {
    await expect(
      vocabularyRepo.update("missing", { german: "x" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes a record and its related rows (cascade)", async () => {
    const created = await vocabularyRepo.create({
      german: "Buch",
      meanings: [{ english: "book" }],
      examples: [{ german: "Ich lese ein Buch." }],
    });

    expect(await vocabularyRepo.remove(created.id)).toBe(true);
    expect(await vocabularyRepo.remove(created.id)).toBe(false);
    expect(await vocabularyRepo.getById(created.id)).toBeNull();
    expect(await vocabularyRepo.search("book")).toHaveLength(0);
  });

  it("searches by headword and by English meaning", async () => {
    await vocabularyRepo.create({
      german: "Wörterbuch",
      meanings: [{ english: "dictionary" }],
    });
    await vocabularyRepo.create({
      german: "Katze",
      meanings: [{ english: "cat" }],
    });

    expect(await vocabularyRepo.search("Wörter")).toHaveLength(1);
    expect(await vocabularyRepo.search("dictionary")).toHaveLength(1);
    expect((await vocabularyRepo.search("nothing-here"))).toHaveLength(0);
  });

  it("rejects invalid input", async () => {
    await expect(vocabularyRepo.create({ german: "   " })).rejects.toBeInstanceOf(
      ValidationError,
    );
    await expect(
      vocabularyRepo.create({ german: "Haus" }),
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      vocabularyRepo.create({
        german: "Haus",
        article: "das",
        meanings: [{ english: "house" }],
      }),
    ).resolves.toMatchObject({ german: "Haus" });
    await expect(
      vocabularyRepo.create({
        german: "Haus",
        article: "ein",
        meanings: [{ english: "house" }],
      }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("progress repository", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("creates one row per subject and accumulates time and attempts", async () => {
    const first = await progressRepo.upsert({
      module: "grammar",
      activityType: "lesson",
      subjectId: "topic-1",
      status: "in_progress",
      timeSpentSeconds: 60,
      attemptCount: 1,
    });

    const second = await progressRepo.upsert({
      module: "grammar",
      activityType: "lesson",
      subjectId: "topic-1",
      status: "completed",
      timeSpentSeconds: 120,
      attemptCount: 2,
      completedAt: new Date(),
    });

    expect(second.id).toBe(first.id);
    expect(second.timeSpentSeconds).toBe(180);
    expect(second.attemptCount).toBe(3);
    expect(second.status).toBe("completed");
    expect(second.completedAt).toBeInstanceOf(Date);
  });

  it("returns null for a subject that has no progress", async () => {
    expect(await progressRepo.getBySubject("grammar", "lesson", "none")).toBeNull();
  });

  it("throws NotFoundError when updating a missing row", async () => {
    await expect(
      progressRepo.update("missing", { status: "completed" }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("keeps null subject ids distinct from real ones", async () => {
    await progressRepo.upsert({ module: "dictionary", activityType: "search" });
    await progressRepo.upsert({
      module: "dictionary",
      activityType: "search",
      subjectId: "word-1",
    });

    expect(await progressRepo.getBySubject("dictionary", "search", null)).not.toBeNull();
    expect(await progressRepo.getBySubject("dictionary", "search", "word-1")).not.toBeNull();
  });
});

describe("exercise repository", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("records an attempt and reads it back", async () => {
    const created = await exerciseRepo.create({
      exerciseType: "writing",
      module: "writing-listening",
      userAnswer: "Ich lerne Deutsch.",
      expectedAnswer: "Ich lerne Deutsch.",
      evaluation: "incorrect",
      score: 0.6,
    });

    expect(await exerciseRepo.getById(created.id)).toMatchObject({
      exerciseType: "writing",
      evaluation: "incorrect",
      score: 0.6,
    });
    expect(await exerciseRepo.listByModule("writing-listening")).toHaveLength(1);
    expect(await exerciseRepo.count()).toBe(1);
  });

  it("returns null for a missing attempt", async () => {
    expect(await exerciseRepo.getById("nope")).toBeNull();
  });

  it("rejects unknown exercise types", async () => {
    await expect(
      exerciseRepo.create({ exerciseType: "telepathy", module: "grammar" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });
});

describe("textbook repository", () => {
  let testDb: TestDatabase;
  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("stores metadata, chapters and lessons", async () => {
    const book = await textbookRepo.create({
      title: "Netzwerk A1",
      author: "Klett",
      sourceType: "pdf",
      filePath: "/books/netzwerk-a1.pdf",
    });

    expect(book.processingStatus).toBe("pending");

    const { chapter, lessons } = await textbookRepo.addChapter({
      textbookId: book.id,
      title: "Kapitel 1",
      lessons: [{ title: "Lektion 1", pageStart: 4, pageEnd: 12 }],
    });

    expect(lessons).toHaveLength(1);
    expect(await textbookRepo.listChapters(book.id)).toHaveLength(1);
    expect(await textbookRepo.listLessons(chapter.id)).toHaveLength(1);
  });

  it("updates processing status and rejects unknown books", async () => {
    const book = await textbookRepo.create({
      title: "Menschen B1",
      sourceType: "epub",
      filePath: "/books/menschen.epub",
    });

    const updated = await textbookRepo.updateStatus(book.id, "ready");
    expect(updated.processingStatus).toBe("ready");

    await expect(
      textbookRepo.updateStatus("missing", "ready"),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("stores bookmarks and notes against a book", async () => {
    const book = await textbookRepo.create({
      title: "Sicher B2",
      sourceType: "pdf",
      filePath: "/books/sicher.pdf",
    });

    await textbookRepo.addBookmark({
      textbookId: book.id,
      label: "Verbtabellen",
      location: "page:18",
    });
    await textbookRepo.addNote({ textbookId: book.id, body: "Review dative." });

    expect(await textbookRepo.listBookmarks(book.id)).toHaveLength(1);
    expect(await textbookRepo.listNotes(book.id)).toHaveLength(1);
  });

  it("rejects a bookmark on an unknown book", async () => {
    await expect(
      textbookRepo.addBookmark({
        textbookId: "missing",
        label: "x",
        location: "page:1",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("cascades deletes to chapters, lessons, bookmarks and notes", async () => {
    const book = await textbookRepo.create({
      title: "Temp",
      sourceType: "epub",
      filePath: "/books/temp.epub",
    });
    const { chapter } = await textbookRepo.addChapter({
      textbookId: book.id,
      title: "Intro",
      lessons: [{ title: "L1" }],
    });
    await textbookRepo.addBookmark({
      textbookId: book.id,
      label: "b",
      location: "page:1",
    });
    await textbookRepo.addNote({ textbookId: book.id, body: "n" });

    expect(await textbookRepo.remove(book.id)).toBe(true);
    expect(await textbookRepo.getById(book.id)).toBeNull();
    expect(await textbookRepo.listChapters(book.id)).toHaveLength(0);
    expect(await textbookRepo.listLessons(chapter.id)).toHaveLength(0);
    expect(await textbookRepo.listBookmarks(book.id)).toHaveLength(0);
    expect(await textbookRepo.listNotes(book.id)).toHaveLength(0);
  });
});
