import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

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
    /** Dictionary entry this saved word came from; null for legacy rows. */
    entryId: text("entry_id").references(() => dictionaryEntries.id, {
      onDelete: "set null",
    }),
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
    index("idx_vocabulary_entry").on(table.entryId),
  ],
);

/** Personal vocabulary lists ("A1 Important Words", "Difficult Verbs", …). */
export const vocabularyLists = sqliteTable("vocabulary_lists", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** List membership — many-to-many between a list and saved vocabulary. */
export const vocabularyListItems = sqliteTable(
  "vocabulary_list_items",
  {
    id: text("id").primaryKey(),
    listId: text("list_id")
      .notNull()
      .references(() => vocabularyLists.id, { onDelete: "cascade" }),
    vocabularyId: text("vocabulary_id")
      .notNull()
      .references(() => vocabulary.id, { onDelete: "cascade" }),
    addedAt: integer("added_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("ux_vocab_list_item").on(table.listId, table.vocabularyId),
    index("idx_vocab_list_items_vocab").on(table.vocabularyId),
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
    /** Grammar-specific extensions (migration 9). */
    exerciseId: text("exercise_id").references(() => grammarExercises.id, {
      onDelete: "set null",
    }),
    topicId: text("topic_id"),
    /** Sentence-pattern practice (migration 11). */
    patternId: text("pattern_id"),
    exerciseRef: text("exercise_ref"),
    hintsUsed: integer("hints_used").notNull().default(0),
    difficulty: integer("difficulty"),
    repeatedMistake: integer("repeated_mistake", { mode: "boolean" })
      .notNull()
      .default(false),
  },
  (table) => [
    index("idx_exercise_attempt").on(table.attemptAt),
    index("idx_exercise_module").on(table.module, table.attemptAt),
    index("idx_exercise_history_topic").on(table.topicId, table.attemptAt),
    index("idx_exercise_history_pattern").on(table.patternId, table.attemptAt),
  ],
);

/** Mastery counters for one sentence pattern. */
export const patternMastery = sqliteTable(
  "pattern_mastery",
  {
    patternId: text("pattern_id")
      .primaryKey()
      .references(() => sentencePatterns.id, { onDelete: "cascade" }),
    exercisesTotal: integer("exercises_total").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    correct: integer("correct").notNull().default(0),
    incorrect: integer("incorrect").notNull().default(0),
    repeatedMistakes: integer("repeated_mistakes").notNull().default(0),
    accuracy: real("accuracy").notNull().default(0),
    status: text("status").notNull().default("not_started"),
    practicedAt: integer("practiced_at", { mode: "timestamp_ms" }),
    masteredAt: integer("mastered_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_pattern_mastery_status").on(table.status)],
);

/* ------------------------------------------------------- dictionary */

/** A licensed dataset that dictionary rows were imported from. */
/** The FSRS configuration actually in use (single row, id = 1). */
export const srsConfig = sqliteTable("srs_config", {
  id: integer("id").primaryKey(),
  algorithm: text("algorithm").notNull(),
  version: text("version").notNull(),
  paramsJson: text("params_json").notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/** Spaced-repetition scheduling state — one row per saved word. */
export const flashcards = sqliteTable(
  "flashcards",
  {
    id: text("id").primaryKey(),
    vocabularyId: text("vocabulary_id")
      .notNull()
      .unique()
      .references(() => vocabulary.id, { onDelete: "cascade" }),
    /** FSRS State: 0 New, 1 Learning, 2 Review, 3 Relearning. */
    state: integer("state").notNull().default(0),
    dueAt: integer("due_at", { mode: "timestamp_ms" }).notNull(),
    stability: real("stability").notNull().default(0),
    difficulty: real("difficulty").notNull().default(0),
    elapsedDays: integer("elapsed_days").notNull().default(0),
    scheduledDays: integer("scheduled_days").notNull().default(0),
    learningSteps: integer("learning_steps").notNull().default(0),
    reps: integer("reps").notNull().default(0),
    lapses: integer("lapses").notNull().default(0),
    lastReviewAt: integer("last_review_at", { mode: "timestamp_ms" }),
    algorithm: text("algorithm").notNull().default("FSRS"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_flashcards_due").on(table.dueAt),
    index("idx_flashcards_state").on(table.state),
  ],
);

export const reviewSessions = sqliteTable(
  "review_sessions",
  {
    id: text("id").primaryKey(),
    source: text("source").notNull(),
    listId: text("list_id").references(() => vocabularyLists.id, {
      onDelete: "set null",
    }),
    /** JSON array of flashcard ids — the session's fixed queue. */
    cardIds: text("card_ids").notNull(),
    position: integer("position").notNull().default(0),
    status: text("status").notNull().default("running"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    reviewedCount: integer("reviewed_count").notNull().default(0),
  },
  (table) => [index("idx_review_sessions_started").on(table.startedAt)],
);

export const reviewLogs = sqliteTable(
  "review_logs",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").references(() => reviewSessions.id, {
      onDelete: "set null",
    }),
    flashcardId: text("flashcard_id")
      .notNull()
      .references(() => flashcards.id, { onDelete: "cascade" }),
    vocabularyId: text("vocabulary_id")
      .notNull()
      .references(() => vocabulary.id, { onDelete: "cascade" }),
    /** FSRS Rating: 1 Again, 2 Hard, 3 Good, 4 Easy. */
    rating: integer("rating").notNull(),
    reviewedAt: integer("reviewed_at", { mode: "timestamp_ms" }).notNull(),
    prevState: integer("prev_state"),
    prevDueAt: integer("prev_due_at", { mode: "timestamp_ms" }),
    prevStability: real("prev_stability"),
    nextState: integer("next_state").notNull(),
    nextDueAt: integer("next_due_at", { mode: "timestamp_ms" }).notNull(),
    nextStability: real("next_stability"),
    elapsedDays: integer("elapsed_days"),
    scheduledDays: integer("scheduled_days"),
    durationMs: integer("duration_ms"),
  },
  (table) => [
    index("idx_review_logs_at").on(table.reviewedAt),
    index("idx_review_logs_vocab").on(table.vocabularyId, table.reviewedAt),
  ],
);

/* ----------------------------------------------------------- grammar exercises */

/** Verified exercise content — separate from how answers are evaluated. */
export const grammarExercises = sqliteTable(
  "grammar_exercises",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    exerciseType: text("exercise_type").notNull(),
    difficulty: integer("difficulty").notNull().default(1),
    instruction: text("instruction").notNull(),
    context: text("context"),
    prompt: text("prompt").notNull(),
    promptLanguage: text("prompt_language").notNull().default("de"),
    optionsJson: text("options_json"),
    answerKeyJson: text("answer_key_json").notNull(),
    explanation: text("explanation"),
    hintsJson: text("hints_json"),
    sourceId: text("source_id").references(() => grammarSources.id, {
      onDelete: "set null",
    }),
    sourceRef: text("source_ref"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_grammar_exercises_topic").on(table.topicId, table.sortOrder),
    index("idx_grammar_exercises_type").on(table.exerciseType),
  ],
);

/** Derived mastery counters for one grammar topic. */
export const grammarMastery = sqliteTable("grammar_mastery", {
  topicId: text("topic_id")
    .primaryKey()
    .references(() => grammarTopics.id, { onDelete: "cascade" }),
  exercisesTotal: integer("exercises_total").notNull().default(0),
  exercisesAttempted: integer("exercises_attempted").notNull().default(0),
  exercisesCorrect: integer("exercises_correct").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  correct: integer("correct").notNull().default(0),
  incorrect: integer("incorrect").notNull().default(0),
  hintsUsed: integer("hints_used").notNull().default(0),
  accuracy: real("accuracy").notNull().default(0),
  status: text("status").notNull().default("not_started"),
  masteredAt: integer("mastered_at", { mode: "timestamp_ms" }),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

/* -------------------------------------------------- learning sessions */

/** One learning session (Writing & Listening sections, extensible). */
export const learningSessions = sqliteTable(
  "learning_sessions",
  {
    id: text("id").primaryKey(),
    section: text("section").notNull(),
    cefrLevel: text("cefr_level").notNull(),
    status: text("status").notNull().default("not_started"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    completedAt: integer("completed_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    itemCount: integer("item_count").notNull().default(0),
    completedCount: integer("completed_count").notNull().default(0),
    correctCount: integer("correct_count").notNull().default(0),
    score: real("score"),
    durationSeconds: integer("duration_seconds").notNull().default(0),
    configJson: text("config_json"),
    feedbackJson: text("feedback_json"),
    sourceRef: text("source_ref"),
  },
  (table) => [
    index("idx_learning_sessions_section").on(table.section, table.startedAt),
    index("idx_learning_sessions_status").on(table.status),
  ],
);

/** A single answer inside a session. */
export const sessionSubmissions = sqliteTable(
  "session_submissions",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => learningSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    prompt: text("prompt"),
    submission: text("submission"),
    expected: text("expected"),
    evaluation: text("evaluation").notNull().default("not_evaluated"),
    score: real("score"),
    feedbackJson: text("feedback_json"),
    hintsUsed: integer("hints_used").notNull().default(0),
    durationMs: integer("duration_ms"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_session_submissions_session").on(table.sessionId, table.position),
  ],
);

/* --------------------------------------------------- story writing */

/** A writing exercise brief (template or user-authored). */
export const writingExercises = sqliteTable(
  "writing_exercises",
  {
    id: text("id").primaryKey(),
    cefrLevel: text("cefr_level").notNull(),
    topic: text("topic").notNull(),
    taskType: text("task_type").notNull(),
    grammarFocus: text("grammar_focus"),
    targetVocabulary: text("target_vocabulary"),
    minWords: integer("min_words"),
    maxWords: integer("max_words"),
    instructions: text("instructions"),
    templateKey: text("template_key"),
    source: text("source").notNull().default("template"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_writing_exercises_level").on(table.cefrLevel)],
);

/** The learner's text plus its evaluation, preserved even on failure. */
export const writingSubmissions = sqliteTable(
  "writing_submissions",
  {
    id: text("id").primaryKey(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => writingExercises.id, { onDelete: "cascade" }),
    sessionId: text("session_id").references(() => learningSessions.id, {
      onDelete: "set null",
    }),
    originalText: text("original_text").notNull(),
    wordCount: integer("word_count").notNull().default(0),
    charCount: integer("char_count").notNull().default(0),
    status: text("status").notNull().default("draft"),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    evaluatedAt: integer("evaluated_at", { mode: "timestamp_ms" }),
    provider: text("provider"),
    model: text("model"),
    overallScore: real("overall_score"),
    categoriesJson: text("categories_json"),
    summaryJson: text("summary_json"),
    lessonsJson: text("lessons_json"),
    correctionsJson: text("corrections_json"),
    correctedText: text("corrected_text"),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_writing_submissions_exercise").on(table.exerciseId, table.createdAt),
    index("idx_writing_submissions_status").on(table.status),
    index("idx_writing_submissions_submitted").on(table.submittedAt),
  ],
);

/* ---------------------------------------------- pronunciation training */

export const pronunciationSources = sqliteTable("pronunciation_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url"),
  license: text("license").notNull(),
  licenseUrl: text("license_url"),
  attribution: text("attribution").notNull(),
  retrievedAt: integer("retrieved_at", { mode: "timestamp_ms" }).notNull(),
});

export const pronunciationTopics = sqliteTable(
  "pronunciation_topics",
  {
    id: text("id").primaryKey(),
    category: text("category").notNull(),
    level: text("level"),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    kind: text("kind").notNull(),
    difficulty: integer("difficulty").notNull().default(1),
    sortOrder: integer("sort_order").notNull().default(0),
    sourceId: text("source_id").references(() => pronunciationSources.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_pron_topics_category").on(table.category, table.sortOrder),
    index("idx_pron_topics_level").on(table.level),
  ],
);

export const pronunciationEntries = sqliteTable(
  "pronunciation_entries",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => pronunciationTopics.id, { onDelete: "cascade" }),
    symbol: text("symbol").notNull(),
    ipa: text("ipa"),
    ipaVariants: text("ipa_variants"),
    syllables: text("syllables"),
    stress: integer("stress"),
    phoneticExplanation: text("phonetic_explanation"),
    tongue: text("tongue"),
    lips: text("lips"),
    jaw: text("jaw"),
    teeth: text("teeth"),
    airflow: text("airflow"),
    voicing: text("voicing"),
    airflowType: text("airflow_type"),
    learnerMistakes: text("learner_mistakes"),
    regional: text("regional"),
    difficulty: integer("difficulty").notNull().default(1),
    cefr: text("cefr"),
    verified: integer("verified", { mode: "boolean" }).notNull().default(false),
    sourceId: text("source_id").references(() => pronunciationSources.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_pron_entries_topic").on(table.topicId),
    index("idx_pron_entries_symbol").on(table.symbol),
    index("idx_pron_entries_ipa").on(table.ipa),
    index("idx_pron_entries_cefr").on(table.cefr),
  ],
);

export const pronunciationExamples = sqliteTable(
  "pronunciation_examples",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => pronunciationEntries.id, { onDelete: "cascade" }),
    german: text("german").notNull(),
    english: text("english"),
    position: integer("position").notNull().default(0),
    sourceId: text("source_id").references(() => pronunciationSources.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("idx_pron_examples_entry").on(table.entryId)],
);

export const pronunciationAudio = sqliteTable(
  "pronunciation_audio",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => pronunciationEntries.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    attribution: text("attribution"),
    sourceId: text("source_id").references(() => pronunciationSources.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("idx_pron_audio_entry").on(table.entryId)],
);

export const pronunciationContrasts = sqliteTable(
  "pronunciation_contrasts",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => pronunciationEntries.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    targetEntryId: text("target_entry_id").references(
      () => pronunciationEntries.id,
      { onDelete: "set null" },
    ),
    note: text("note"),
  },
  (table) => [index("idx_pron_contrasts_entry").on(table.entryId)],
);

export const pronunciationRelations = sqliteTable(
  "pronunciation_relations",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => pronunciationEntries.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(),
    targetTopicId: text("target_topic_id").references(() => pronunciationTopics.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("idx_pron_relations_entry").on(table.entryId)],
);

export const pronunciationVocabulary = sqliteTable(
  "pronunciation_vocabulary",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => pronunciationEntries.id, { onDelete: "cascade" }),
    dictionaryEntryId: text("dictionary_entry_id")
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("ux_pron_vocab").on(table.entryId, table.dictionaryEntryId),
    index("idx_pron_vocab_dictionary").on(table.dictionaryEntryId),
  ],
);

/* ------------------------------------------------ question & answer */

/** One Q&A practice session. */
export const qaSessions = sqliteTable(
  "qa_sessions",
  {
    id: text("id").primaryKey(),
    cefrLevel: text("cefr_level").notNull(),
    status: text("status").notNull().default("in_progress"),
    position: integer("position").notNull().default(0),
    questionCount: integer("question_count").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_qa_sessions_status").on(table.status, table.startedAt)],
);

/** One answer and (when available) its structured evaluation. */
export const qaAttempts = sqliteTable(
  "qa_attempts",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => qaSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    question: text("question").notNull(),
    questionRef: text("question_ref").notNull(),
    topic: text("topic"),
    referenceJson: text("reference_json"),
    answer: text("answer").notNull(),
    status: text("status").notNull().default("submitted"),
    evaluationJson: text("evaluation_json"),
    score: real("score"),
    grammarJson: text("grammar_json"),
    lessonsJson: text("lessons_json"),
    cefrLevel: text("cefr_level").notNull(),
    repeatedMistake: integer("repeated_mistake", { mode: "boolean" })
      .notNull()
      .default(false),
    error: text("error"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    evaluatedAt: integer("evaluated_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("idx_qa_attempts_session").on(table.sessionId, table.position),
    index("idx_qa_attempts_status").on(table.status),
    index("idx_qa_attempts_created").on(table.createdAt),
  ],
);

/* --------------------------------------------------- audio dictation */

/**
 * A dictation exercise instance. `exerciseRef` is deterministic
 * (`dict-<dictionary entry id>`), so the two-playback limit is stored once and
 * cannot be reset by restarting the session.
 */
export const dictationAttempts = sqliteTable(
  "dictation_attempts",
  {
    id: text("id").primaryKey(),
    exerciseRef: text("exercise_ref").notNull().unique(),
    entryId: text("entry_id").notNull(),
    cefrLevel: text("cefr_level").notNull(),
    difficulty: integer("difficulty").notNull().default(1),
    playCount: integer("play_count").notNull().default(0),
    status: text("status").notNull().default("in_progress"),
    submission: text("submission"),
    accuracy: real("accuracy"),
    spellingAccuracy: real("spelling_accuracy"),
    punctuationAccuracy: real("punctuation_accuracy"),
    capitalizationAccuracy: real("capitalization_accuracy"),
    wordCount: integer("word_count"),
    differencesJson: text("differences_json"),
    feedbackJson: text("feedback_json"),
    correctedText: text("corrected_text"),
    error: text("error"),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_dictation_attempts_status").on(table.status),
    index("idx_dictation_attempts_started").on(table.startedAt),
    index("idx_dictation_attempts_entry").on(table.entryId),
  ],
);

/* ---------------------------------------------------- sentence patterns */

export const patternSources = sqliteTable("pattern_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url"),
  license: text("license").notNull(),
  licenseUrl: text("license_url"),
  attribution: text("attribution").notNull(),
  retrievedAt: integer("retrieved_at", { mode: "timestamp_ms" }).notNull(),
});

export const patternCategories = sqliteTable(
  "pattern_categories",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    defaultCefr: text("default_cefr"),
  },
  (table) => [index("idx_pattern_categories_sort").on(table.sortOrder)],
);

export const sentencePatterns = sqliteTable(
  "sentence_patterns",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => patternCategories.id, { onDelete: "cascade" }),
    cefrLevel: text("cefr_level"),
    levelSource: text("level_source").notNull().default("curriculum_default"),
    title: text("title").notNull(),
    purpose: text("purpose"),
    contextOfUse: text("context_of_use"),
    germanTemplate: text("german_template").notNull(),
    englishExplanation: text("english_explanation"),
    register: text("register"),
    slotsJson: text("slots_json"),
    variantsJson: text("variants_json"),
    mistakesJson: text("mistakes_json"),
    audioJson: text("audio_json"),
    sourceId: text("source_id").references(() => patternSources.id, {
      onDelete: "set null",
    }),
    sourceRef: text("source_ref"),
    verification: text("verification").notNull().default("source_verified"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_sentence_patterns_category").on(table.categoryId, table.sortOrder),
    index("idx_sentence_patterns_cefr").on(table.cefrLevel),
    index("idx_sentence_patterns_verify").on(table.verification),
  ],
);

export const patternExamples = sqliteTable(
  "pattern_examples",
  {
    id: text("id").primaryKey(),
    patternId: text("pattern_id")
      .notNull()
      .references(() => sentencePatterns.id, { onDelete: "cascade" }),
    german: text("german").notNull(),
    english: text("english"),
    position: integer("position").notNull().default(0),
    sourceId: text("source_id").references(() => patternSources.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("idx_pattern_examples_pattern").on(table.patternId, table.position)],
);

export const patternRelations = sqliteTable(
  "pattern_relations",
  {
    id: text("id").primaryKey(),
    patternId: text("pattern_id")
      .notNull()
      .references(() => sentencePatterns.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(),
    targetPatternId: text("target_pattern_id")
      .notNull()
      .references(() => sentencePatterns.id, { onDelete: "cascade" }),
  },
  (table) => [
    uniqueIndex("ux_pattern_relations").on(
      table.patternId,
      table.relationType,
      table.targetPatternId,
    ),
    index("idx_pattern_relations_target").on(table.targetPatternId),
  ],
);

/** Sentence patterns ↔ grammar topics (existing grammar curriculum). */
export const patternGrammarLinks = sqliteTable(
  "pattern_grammar_links",
  {
    id: text("id").primaryKey(),
    patternId: text("pattern_id")
      .notNull()
      .references(() => sentencePatterns.id, { onDelete: "cascade" }),
    topicSlug: text("topic_slug").notNull(),
    note: text("note"),
  },
  (table) => [
    uniqueIndex("ux_pattern_grammar_links").on(table.patternId, table.topicSlug),
    index("idx_pattern_grammar_topic").on(table.topicSlug),
  ],
);

/* --------------------------------------------------------------- grammar */

/** A licensed content source referenced by imported grammar rows. */
export const grammarSources = sqliteTable("grammar_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  url: text("url"),
  license: text("license").notNull(),
  licenseUrl: text("license_url"),
  attribution: text("attribution").notNull(),
  retrievedAt: integer("retrieved_at", { mode: "timestamp_ms" }).notNull(),
});

export const grammarLevels = sqliteTable("grammar_levels", {
  code: text("code").primaryKey(),
  title: text("title").notNull(),
  description: text("description"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const grammarCategories = sqliteTable(
  "grammar_categories",
  {
    id: text("id").primaryKey(),
    levelCode: text("level_code")
      .notNull()
      .references(() => grammarLevels.code, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_grammar_categories_level").on(table.levelCode, table.sortOrder)],
);

export const grammarTopics = sqliteTable(
  "grammar_topics",
  {
    id: text("id").primaryKey(),
    categoryId: text("category_id")
      .notNull()
      .references(() => grammarCategories.id, { onDelete: "cascade" }),
    levelCode: text("level_code")
      .notNull()
      .references(() => grammarLevels.code, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** German names of the concept, comma-separated (curriculum metadata). */
    germanTerms: text("german_terms"),
    shortDescription: text("short_description"),
    difficulty: integer("difficulty").notNull().default(1),
    contentStatus: text("content_status").notNull().default("structure_only"),
    sourceId: text("source_id").references(() => grammarSources.id, {
      onDelete: "set null",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("idx_grammar_topics_level").on(table.levelCode, table.sortOrder),
    index("idx_grammar_topics_category").on(table.categoryId, table.sortOrder),
  ],
);

export const grammarExplanations = sqliteTable(
  "grammar_explanations",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    language: text("language").notNull().default("en"),
    englishExplanation: text("english_explanation").notNull(),
    germanTerminology: text("german_terminology"),
    whenWhy: text("when_why"),
    formula: text("formula"),
    conditions: text("conditions"),
    exceptions: text("exceptions"),
    sourceId: text("source_id").references(() => grammarSources.id, {
      onDelete: "set null",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_grammar_explanations_topic").on(table.topicId)],
);

export const grammarExamples = sqliteTable(
  "grammar_examples",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    german: text("german").notNull(),
    english: text("english"),
    explanation: text("explanation"),
    highlight: text("highlight"),
    sourceId: text("source_id").references(() => grammarSources.id, {
      onDelete: "set null",
    }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [index("idx_grammar_examples_topic").on(table.topicId, table.sortOrder)],
);

export const grammarMistakes = sqliteTable(
  "grammar_mistakes",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    incorrect: text("incorrect").notNull(),
    correct: text("correct").notNull(),
    explanation: text("explanation").notNull(),
    ruleText: text("rule_text"),
    sourceId: text("source_id").references(() => grammarSources.id, {
      onDelete: "set null",
    }),
  },
  (table) => [index("idx_grammar_mistakes_topic").on(table.topicId)],
);

export const grammarTopicRelations = sqliteTable(
  "grammar_topic_relations",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(),
    targetTopicId: text("target_topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("idx_grammar_relations_topic").on(table.topicId, table.relationType),
    uniqueIndex("ux_grammar_relations").on(
      table.topicId,
      table.relationType,
      table.targetTopicId,
    ),
  ],
);

/** Reserved for exercises / vocabulary / sentence patterns in later tasks. */
export const grammarTopicLinks = sqliteTable(
  "grammar_topic_links",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => grammarTopics.id, { onDelete: "cascade" }),
    targetType: text("target_type").notNull(),
    targetId: text("target_id").notNull(),
    note: text("note"),
  },
  (table) => [index("idx_grammar_links_topic").on(table.topicId, table.targetType)],
);

export const dictionarySources = sqliteTable("dictionary_sources", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  edition: text("edition"),
  version: text("version"),
  license: text("license").notNull(),
  licenseUrl: text("license_url"),
  attribution: text("attribution").notNull(),
  url: text("url"),
  importedAt: integer("imported_at", { mode: "timestamp_ms" }).notNull(),
});

export const dictionaryEntries = sqliteTable(
  "dictionary_entries",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => dictionarySources.id, { onDelete: "cascade" }),
    sourceEntryId: text("source_entry_id").notNull(),
    sourceUrl: text("source_url"),
    headword: text("headword").notNull(),
    headwordNorm: text("headword_norm").notNull(),
    headwordFolded: text("headword_folded").notNull(),
    language: text("language").notNull().default("de"),
    partOfSpeech: text("part_of_speech"),
    posRaw: text("pos_raw"),
    cefrLevel: text("cefr_level"),
    gender: text("gender"),
    article: text("article"),
    plural: text("plural"),
    genitive: text("genitive"),
    infinitive: text("infinitive"),
    auxiliaryVerb: text("auxiliary_verb"),
    pastParticiple: text("past_participle"),
    prateritum: text("prateritum"),
    separable: integer("separable", { mode: "boolean" }),
    reflexive: integer("reflexive", { mode: "boolean" }),
    comparative: text("comparative"),
    superlative: text("superlative"),
    ipa: text("ipa"),
    syllables: text("syllables"),
    stress: text("stress"),
    audioUrl: text("audio_url"),
    audioAttribution: text("audio_attribution"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("ux_dict_entry_source").on(table.sourceId, table.sourceEntryId),
    index("idx_dict_entries_norm").on(table.language, table.headwordNorm),
    index("idx_dict_entries_folded").on(table.headwordFolded),
    index("idx_dict_entries_lemma").on(table.headword),
    index("idx_dict_entries_pos").on(table.partOfSpeech),
  ],
);

export const dictionarySenses = sqliteTable(
  "dictionary_senses",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: "cascade" }),
    sourceSenseId: text("source_sense_id"),
    position: integer("position").notNull().default(0),
    definition: text("definition"),
    usageLabel: text("usage_label"),
    tags: text("tags"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("idx_dict_senses_entry").on(table.entryId, table.position)],
);

export const dictionaryTranslations = sqliteTable(
  "dictionary_translations",
  {
    id: text("id").primaryKey(),
    senseId: text("sense_id")
      .notNull()
      .references(() => dictionarySenses.id, { onDelete: "cascade" }),
    language: text("language").notNull().default("en"),
    text: text("text").notNull(),
    textNorm: text("text_norm").notNull(),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    index("idx_dict_trans_norm").on(table.language, table.textNorm),
    index("idx_dict_trans_text").on(table.text),
  ],
);

export const dictionaryExamples = sqliteTable(
  "dictionary_examples",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: "cascade" }),
    senseId: text("sense_id").references(() => dictionarySenses.id, {
      onDelete: "cascade",
    }),
    german: text("german").notNull(),
    english: text("english"),
    reference: text("reference"),
    sourceId: text("source_id").references(() => dictionarySources.id, {
      onDelete: "set null",
    }),
    attribution: text("attribution"),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    index("idx_dict_examples_entry").on(table.entryId),
    index("idx_dict_examples_de").on(table.german),
  ],
);

export const dictionaryRelationships = sqliteTable(
  "dictionary_relationships",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: "cascade" }),
    relationType: text("relation_type").notNull(),
    targetWord: text("target_word").notNull(),
    targetEntryId: text("target_entry_id").references(
      () => dictionaryEntries.id,
      { onDelete: "set null" },
    ),
    senseId: text("sense_id").references(() => dictionarySenses.id, {
      onDelete: "cascade",
    }),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    index("idx_dict_rel_entry").on(table.entryId, table.relationType),
    index("idx_dict_rel_target").on(table.targetWord),
  ],
);

/** Inflected surface forms supplied by the source's inflection tables. */
export const dictionaryForms = sqliteTable(
  "dictionary_forms",
  {
    id: text("id").primaryKey(),
    entryId: text("entry_id")
      .notNull()
      .references(() => dictionaryEntries.id, { onDelete: "cascade" }),
    form: text("form").notNull(),
    formNorm: text("form_norm").notNull(),
    formFolded: text("form_folded").notNull(),
    tags: text("tags"),
    position: integer("position").notNull().default(0),
  },
  (table) => [
    index("idx_dict_forms_folded").on(table.formFolded),
    index("idx_dict_forms_norm").on(table.formNorm),
    index("idx_dict_forms_entry").on(table.entryId),
  ],
);

export const dictionaryImportRuns = sqliteTable(
  "dictionary_import_runs",
  {
    id: text("id").primaryKey(),
    sourceId: text("source_id")
      .notNull()
      .references(() => dictionarySources.id, { onDelete: "cascade" }),
    filePath: text("file_path").notNull(),
    status: text("status").notNull(),
    recordsProcessed: integer("records_processed").notNull().default(0),
    recordsInserted: integer("records_inserted").notNull().default(0),
    recordsSkipped: integer("records_skipped").notNull().default(0),
    recordsInvalid: integer("records_invalid").notNull().default(0),
    duplicatesDetected: integer("duplicates_detected").notNull().default(0),
    sensesInserted: integer("senses_inserted").notNull().default(0),
    translationsInserted: integer("translations_inserted").notNull().default(0),
    examplesInserted: integer("examples_inserted").notNull().default(0),
    relationshipsInserted: integer("relationships_inserted").notNull().default(0),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    error: text("error"),
  },
  (table) => [index("idx_dict_runs_started").on(table.startedAt)],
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
  vocabularyLists,
  vocabularyListItems,
  srsConfig,
  flashcards,
  reviewSessions,
  reviewLogs,
  grammarSources,
  grammarLevels,
  grammarCategories,
  grammarTopics,
  grammarExplanations,
  grammarExamples,
  grammarMistakes,
  grammarTopicRelations,
  grammarTopicLinks,
  grammarExercises,
  grammarMastery,
  patternSources,
  patternCategories,
  sentencePatterns,
  patternExamples,
  patternRelations,
  patternGrammarLinks,
  patternMastery,
  learningSessions,
  sessionSubmissions,
  writingExercises,
  writingSubmissions,
  dictationAttempts,
  qaSessions,
  qaAttempts,
  pronunciationSources,
  pronunciationTopics,
  pronunciationEntries,
  pronunciationExamples,
  pronunciationAudio,
  pronunciationContrasts,
  pronunciationRelations,
  pronunciationVocabulary,
  dictionarySources,
  dictionaryEntries,
  dictionarySenses,
  dictionaryTranslations,
  dictionaryExamples,
  dictionaryRelationships,
  dictionaryImportRuns,
};

export type Schema = typeof schema;
