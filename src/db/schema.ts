import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Drizzle schema for the local SQLite database.
 *
 * Conventions:
 *   - ids are application-generated uuid text (offline-safe, merge-friendly)
 *   - timestamps are stored as INTEGER epoch milliseconds, exposed as Date
 *   - booleans are INTEGER 0/1
 *   - JSON payloads are TEXT and parsed by the repository layer
 *
 * Column definitions mirror `migrations.ts` exactly; `tests/database.test.ts`
 * exercises every table so a drift fails the suite rather than production.
 * Extend by appending a new migration — never by editing an applied one.
 */

/* --------------------------------------------------------------- settings */

/** Key/value application preferences. Values are JSON-encoded. */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/* ------------------------------------------------------------- vocabulary */

export const vocabulary = sqliteTable(
  "vocabulary",
  {
    id: text("id").primaryKey(),
    german: text("german").notNull(),
    wordType: text("word_type"),
    article: text("article"),
    plural: text("plural"),
    ipa: text("ipa"),
    favorite: integer("favorite", { mode: "boolean" }).notNull().default(false),
    notes: text("notes"),
    learningStatus: text("learning_status").notNull().default("new"),
    source: text("source"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_vocabulary_german").on(table.german),
    index("idx_vocabulary_status").on(table.learningStatus),
    index("idx_vocabulary_fav").on(table.favorite),
  ],
);

/** One English meaning of a German headword (a word can have several). */
export const vocabularyMeanings = sqliteTable(
  "vocabulary_meanings",
  {
    id: text("id").primaryKey(),
    vocabularyId: text("vocabulary_id")
      .notNull()
      .references(() => vocabulary.id, { onDelete: "cascade" }),
    english: text("english").notNull(),
    partOfSpeech: text("part_of_speech"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_meanings_vocabulary").on(table.vocabularyId, table.sortOrder)],
);

/** Example sentences attached to a headword. */
export const vocabularyExamples = sqliteTable(
  "vocabulary_examples",
  {
    id: text("id").primaryKey(),
    vocabularyId: text("vocabulary_id")
      .notNull()
      .references(() => vocabulary.id, { onDelete: "cascade" }),
    german: text("german").notNull(),
    english: text("english"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_examples_vocabulary").on(table.vocabularyId, table.sortOrder)],
);

/* ------------------------------------------------------- learning progress */

/** Current state of one (module, activity, subject) combination. */
export const learningProgress = sqliteTable(
  "learning_progress",
  {
    id: text("id").primaryKey(),
    module: text("module").notNull(),
    activityType: text("activity_type").notNull(),
    subjectId: text("subject_id"),
    status: text("status").notNull().default("not_started"),
    score: real("score"),
    timeSpentSeconds: integer("time_spent_seconds").notNull().default(0),
    attemptCount: integer("attempt_count").notNull().default(0),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_progress_module").on(table.module, table.activityType),
    index("idx_progress_status").on(table.status),
  ],
);

/** Chronological history of meaningful learning events. */
export const learningActivity = sqliteTable(
  "learning_activity",
  {
    id: text("id").primaryKey(),
    module: text("module").notNull(),
    activityType: text("activity_type").notNull(),
    subjectId: text("subject_id"),
    title: text("title").notNull(),
    detail: text("detail"),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_activity_occurred").on(table.occurredAt),
    index("idx_activity_module").on(table.module, table.occurredAt),
  ],
);

/* ------------------------------------------------------- textbook library */

export const textbooks = sqliteTable(
  "textbooks",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    author: text("author"),
    language: text("language").notNull().default("de"),
    sourceType: text("source_type").notNull(),
    filePath: text("file_path").notNull(),
    checksum: text("checksum"),
    processingStatus: text("processing_status").notNull().default("pending"),
    error: text("error"),
    importedAt: integer("imported_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_textbooks_status").on(table.processingStatus)],
);

export const textbookChapters = sqliteTable(
  "textbook_chapters",
  {
    id: text("id").primaryKey(),
    textbookId: text("textbook_id")
      .notNull()
      .references(() => textbooks.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_chapters_textbook").on(table.textbookId, table.sortOrder)],
);

export const textbookLessons = sqliteTable(
  "textbook_lessons",
  {
    id: text("id").primaryKey(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => textbookChapters.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
    pageStart: integer("page_start"),
    pageEnd: integer("page_end"),
  },
  (table) => [index("idx_lessons_chapter").on(table.chapterId, table.sortOrder)],
);

export const textbookBookmarks = sqliteTable(
  "textbook_bookmarks",
  {
    id: text("id").primaryKey(),
    textbookId: text("textbook_id")
      .notNull()
      .references(() => textbooks.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").references(() => textbookLessons.id, {
      onDelete: "set null",
    }),
    label: text("label").notNull(),
    location: text("location").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_bookmarks_textbook").on(table.textbookId, table.createdAt)],
);

export const textbookNotes = sqliteTable(
  "textbook_notes",
  {
    id: text("id").primaryKey(),
    textbookId: text("textbook_id")
      .notNull()
      .references(() => textbooks.id, { onDelete: "cascade" }),
    lessonId: text("lesson_id").references(() => textbookLessons.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_notes_textbook").on(table.textbookId, table.createdAt)],
);

/* -------------------------------------------------------- exercise history */

export const exerciseHistory = sqliteTable(
  "exercise_history",
  {
    id: text("id").primaryKey(),
    exerciseType: text("exercise_type").notNull(),
    module: text("module").notNull(),
    userAnswer: text("user_answer"),
    expectedAnswer: text("expected_answer"),
    evaluation: text("evaluation").notNull().default("pending"),
    score: real("score"),
    attemptAt: integer("attempt_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_exercise_attempt").on(table.attemptAt),
    index("idx_exercise_module").on(table.module, table.attemptAt),
  ],
);

export const schema = {
  settings,
  vocabulary,
  vocabularyMeanings,
  vocabularyExamples,
  learningProgress,
  learningActivity,
  textbooks,
  textbookChapters,
  textbookLessons,
  textbookBookmarks,
  textbookNotes,
  exerciseHistory,
};

export type Schema = typeof schema;
