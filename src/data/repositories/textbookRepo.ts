import { asc, eq } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  textbookBookmarks,
  textbookChapters,
  textbookLessons,
  textbookNotes,
  textbooks,
} from "@/db/schema";
import { NotFoundError } from "@/db/errors";
import {
  newId,
  now,
  optionalString,
  requireEnum,
  requireLimit,
  requireString,
} from "./shared";

export const SOURCE_TYPES = ["pdf", "epub", "html"] as const;
export const PROCESSING_STATUSES = [
  "pending",
  "processing",
  "ready",
  "failed",
] as const;

export type SourceType = (typeof SOURCE_TYPES)[number];
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export type TextbookRow = typeof textbooks.$inferSelect;
export type ChapterRow = typeof textbookChapters.$inferSelect;
export type LessonRow = typeof textbookLessons.$inferSelect;
export type BookmarkRow = typeof textbookBookmarks.$inferSelect;
export type NoteRow = typeof textbookNotes.$inferSelect;

/**
 * Textbook library persistence.
 *
 * Only metadata, structure and reader annotations are stored. Document parsing,
 * file import and OCR arrive in a later task; the original file itself is
 * referenced by path and never copied into the database.
 */
export const textbookRepo = {
  async create(input: {
    title: string;
    author?: string | null;
    language?: string;
    sourceType: string;
    filePath: string;
    checksum?: string | null;
    processingStatus?: string;
  }): Promise<TextbookRow> {
    const title = requireString(input.title, "title", 500);
    const author = optionalString(input.author, "author", 300);
    const language = requireString(input.language ?? "de", "language", 16);
    const sourceType = requireEnum(input.sourceType, "sourceType", SOURCE_TYPES);
    const filePath = requireString(input.filePath, "filePath", 1000);
    const checksum = optionalString(input.checksum, "checksum", 128);
    const processingStatus = input.processingStatus
      ? requireEnum(input.processingStatus, "processingStatus", PROCESSING_STATUSES)
      : ("pending" as ProcessingStatus);

    const id = newId();
    const timestamp = now();
    getDb()
      .insert(textbooks)
      .values({
        id,
        title,
        author,
        language,
        sourceType,
        filePath,
        checksum,
        processingStatus,
        importedAt: timestamp,
        updatedAt: timestamp,
      })
      .run();

    const rows = await getDb()
      .select()
      .from(textbooks)
      .where(eq(textbooks.id, id))
      .limit(1);
    return rows[0];
  },

  async getById(id: string): Promise<TextbookRow | null> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(textbooks)
      .where(eq(textbooks.id, normalized))
      .limit(1);
    return rows[0] ?? null;
  },

  async list(limit = 50): Promise<TextbookRow[]> {
    const capped = requireLimit(limit, 50, 200);
    return getDb()
      .select()
      .from(textbooks)
      .orderBy(asc(textbooks.title))
      .limit(capped)
      .all();
  },

  /** Updates processing status; throws for an unknown textbook. */
  async updateStatus(
    id: string,
    processingStatus: string,
    error?: string | null,
  ): Promise<TextbookRow> {
    const normalized = requireString(id, "id", 64);
    const status = requireEnum(processingStatus, "processingStatus", PROCESSING_STATUSES);
    const existing = await textbookRepo.getById(normalized);
    if (!existing) throw new NotFoundError("textbook", normalized);

    getDb()
      .update(textbooks)
      .set({
        processingStatus: status,
        error: optionalString(error, "error", 1000),
        updatedAt: now(),
      })
      .where(eq(textbooks.id, normalized))
      .run();

    const rows = await getDb()
      .select()
      .from(textbooks)
      .where(eq(textbooks.id, normalized))
      .limit(1);
    return rows[0];
  },

  async remove(id: string): Promise<boolean> {
    const normalized = requireString(id, "id", 64);
    const result = getDb().delete(textbooks).where(eq(textbooks.id, normalized)).run();
    return Number(result.changes ?? 0) > 0;
  },

  /** Adds a chapter and its lessons atomically. */
  async addChapter(input: {
    textbookId: string;
    title: string;
    sortOrder?: number;
    lessons?: Array<{ title: string; sortOrder?: number; pageStart?: number | null; pageEnd?: number | null }>;
  }): Promise<{ chapter: ChapterRow; lessons: LessonRow[] }> {
    const textbookId = requireString(input.textbookId, "textbookId", 64);
    const title = requireString(input.title, "title", 500);
    const sortOrder = input.sortOrder ?? 0;

    const lessons = (input.lessons ?? []).map((lesson, index) => ({
      id: newId(),
      title: requireString(lesson.title, `lessons[${index}].title`, 500),
      sortOrder: lesson.sortOrder ?? index,
      pageStart: lesson.pageStart ?? null,
      pageEnd: lesson.pageEnd ?? null,
    }));

    const chapterId = newId();

    withTransaction((db) => {
      const parent = db
        .select({ id: textbooks.id })
        .from(textbooks)
        .where(eq(textbooks.id, textbookId))
        .limit(1)
        .all();
      if (!parent[0]) throw new NotFoundError("textbook", textbookId);

      db.insert(textbookChapters)
        .values({ id: chapterId, textbookId, title, sortOrder })
        .run();

      if (lessons.length > 0) {
        db.insert(textbookLessons)
          .values(lessons.map((lesson) => ({ ...lesson, chapterId })))
          .run();
      }
    });

    const chapter = await getDb()
      .select()
      .from(textbookChapters)
      .where(eq(textbookChapters.id, chapterId))
      .limit(1);
    const storedLessons = await getDb()
      .select()
      .from(textbookLessons)
      .where(eq(textbookLessons.chapterId, chapterId))
      .orderBy(asc(textbookLessons.sortOrder));

    return { chapter: chapter[0], lessons: storedLessons };
  },

  async listChapters(textbookId: string): Promise<ChapterRow[]> {
    const normalized = requireString(textbookId, "textbookId", 64);
    return getDb()
      .select()
      .from(textbookChapters)
      .where(eq(textbookChapters.textbookId, normalized))
      .orderBy(asc(textbookChapters.sortOrder))
      .all();
  },

  async listLessons(chapterId: string): Promise<LessonRow[]> {
    const normalized = requireString(chapterId, "chapterId", 64);
    return getDb()
      .select()
      .from(textbookLessons)
      .where(eq(textbookLessons.chapterId, normalized))
      .orderBy(asc(textbookLessons.sortOrder))
      .all();
  },

  async addBookmark(input: {
    textbookId: string;
    lessonId?: string | null;
    label: string;
    location: string;
  }): Promise<BookmarkRow> {
    const textbookId = requireString(input.textbookId, "textbookId", 64);
    const lessonId = optionalString(input.lessonId ?? null, "lessonId", 64);
    const label = requireString(input.label, "label", 300);
    const location = requireString(input.location, "location", 500);
    const id = newId();

    withTransaction((db) => {
      const parent = db
        .select({ id: textbooks.id })
        .from(textbooks)
        .where(eq(textbooks.id, textbookId))
        .limit(1)
        .all();
      if (!parent[0]) throw new NotFoundError("textbook", textbookId);
      db.insert(textbookBookmarks)
        .values({ id, textbookId, lessonId, label, location, createdAt: now() })
        .run();
    });

    const rows = await getDb()
      .select()
      .from(textbookBookmarks)
      .where(eq(textbookBookmarks.id, id))
      .limit(1);
    return rows[0];
  },

  async listBookmarks(textbookId: string): Promise<BookmarkRow[]> {
    const normalized = requireString(textbookId, "textbookId", 64);
    return getDb()
      .select()
      .from(textbookBookmarks)
      .where(eq(textbookBookmarks.textbookId, normalized))
      .orderBy(asc(textbookBookmarks.createdAt))
      .all();
  },

  async addNote(input: {
    textbookId: string;
    lessonId?: string | null;
    body: string;
  }): Promise<NoteRow> {
    const textbookId = requireString(input.textbookId, "textbookId", 64);
    const lessonId = optionalString(input.lessonId ?? null, "lessonId", 64);
    const body = requireString(input.body, "body", 8000);
    const id = newId();
    const timestamp = now();

    withTransaction((db) => {
      const parent = db
        .select({ id: textbooks.id })
        .from(textbooks)
        .where(eq(textbooks.id, textbookId))
        .limit(1)
        .all();
      if (!parent[0]) throw new NotFoundError("textbook", textbookId);
      db.insert(textbookNotes)
        .values({ id, textbookId, lessonId, body, createdAt: timestamp, updatedAt: timestamp })
        .run();
    });

    const rows = await getDb()
      .select()
      .from(textbookNotes)
      .where(eq(textbookNotes.id, id))
      .limit(1);
    return rows[0];
  },

  async listNotes(textbookId: string): Promise<NoteRow[]> {
    const normalized = requireString(textbookId, "textbookId", 64);
    return getDb()
      .select()
      .from(textbookNotes)
      .where(eq(textbookNotes.textbookId, normalized))
      .orderBy(asc(textbookNotes.createdAt))
      .all();
  },
};
