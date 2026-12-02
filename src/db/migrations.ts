import { createHash } from "node:crypto";
import type { Database } from "better-sqlite3";
import { MigrationError } from "./errors";

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

/**
 * Ordered, incremental migrations.
 *
 * - Applied migrations are recorded in `schema_migrations` with a checksum, so
 *   the schema version is always known and a modified migration is detected.
 * - Each migration runs inside a single transaction: a failure rolls back and
 *   is recorded nowhere, leaving the database exactly as it was.
 * - Existing tables use `IF NOT EXISTS` and no statement drops or rewrites
 *   user data, so re-running or upgrading never deletes records.
 *
 * Future tasks append a new entry with the next version number — the database
 * is never recreated.
 */
export const migrations: Migration[] = [
  {
    version: 1,
    name: "init",
    sql: `
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version    INTEGER PRIMARY KEY,
        name       TEXT NOT NULL,
        checksum   TEXT NOT NULL,
        applied_at INTEGER NOT NULL
      );

      -- ---------------------------------------------------------- settings
      CREATE TABLE IF NOT EXISTS settings (
        key        TEXT PRIMARY KEY,
        value      TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- -------------------------------------------------------- vocabulary
      CREATE TABLE IF NOT EXISTS vocabulary (
        id              TEXT PRIMARY KEY,
        german          TEXT NOT NULL,
        word_type       TEXT,
        article         TEXT,
        plural          TEXT,
        ipa             TEXT,
        favorite        INTEGER NOT NULL DEFAULT 0,
        notes           TEXT,
        learning_status TEXT NOT NULL DEFAULT 'new',
        source          TEXT,
        created_at      INTEGER NOT NULL,
        updated_at      INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_vocabulary_german  ON vocabulary(german);
      CREATE INDEX IF NOT EXISTS idx_vocabulary_status  ON vocabulary(learning_status);
      CREATE INDEX IF NOT EXISTS idx_vocabulary_fav     ON vocabulary(favorite);

      CREATE TABLE IF NOT EXISTS vocabulary_meanings (
        id             TEXT PRIMARY KEY,
        vocabulary_id  TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
        english        TEXT NOT NULL,
        part_of_speech TEXT,
        sort_order     INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_meanings_vocabulary
        ON vocabulary_meanings(vocabulary_id, sort_order);

      CREATE TABLE IF NOT EXISTS vocabulary_examples (
        id            TEXT PRIMARY KEY,
        vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
        german        TEXT NOT NULL,
        english       TEXT,
        sort_order    INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_examples_vocabulary
        ON vocabulary_examples(vocabulary_id, sort_order);

      -- ------------------------------------------------ learning progress
      CREATE TABLE IF NOT EXISTS learning_progress (
        id                  TEXT PRIMARY KEY,
        module              TEXT NOT NULL,
        activity_type       TEXT NOT NULL,
        subject_id          TEXT,
        status              TEXT NOT NULL DEFAULT 'not_started',
        score               REAL,
        time_spent_seconds  INTEGER NOT NULL DEFAULT 0,
        attempt_count       INTEGER NOT NULL DEFAULT 0,
        completed_at        INTEGER,
        created_at          INTEGER NOT NULL,
        updated_at          INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_progress_module
        ON learning_progress(module, activity_type);
      CREATE INDEX IF NOT EXISTS idx_progress_status
        ON learning_progress(status);

      -- ------------------------------------------------ learning activity
      CREATE TABLE IF NOT EXISTS learning_activity (
        id            TEXT PRIMARY KEY,
        module        TEXT NOT NULL,
        activity_type TEXT NOT NULL,
        subject_id    TEXT,
        title         TEXT NOT NULL,
        detail        TEXT,
        occurred_at   INTEGER NOT NULL,
        created_at    INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_activity_occurred
        ON learning_activity(occurred_at DESC);
      CREATE INDEX IF NOT EXISTS idx_activity_module
        ON learning_activity(module, occurred_at DESC);

      -- ------------------------------------------------ textbook library
      CREATE TABLE IF NOT EXISTS textbooks (
        id                TEXT PRIMARY KEY,
        title             TEXT NOT NULL,
        author            TEXT,
        language          TEXT NOT NULL DEFAULT 'de',
        source_type       TEXT NOT NULL,
        file_path         TEXT NOT NULL,
        checksum          TEXT,
        processing_status TEXT NOT NULL DEFAULT 'pending',
        error             TEXT,
        imported_at       INTEGER NOT NULL,
        updated_at        INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_textbooks_status
        ON textbooks(processing_status);

      CREATE TABLE IF NOT EXISTS textbook_chapters (
        id          TEXT PRIMARY KEY,
        textbook_id TEXT NOT NULL REFERENCES textbooks(id) ON DELETE CASCADE,
        title       TEXT NOT NULL,
        sort_order  INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_chapters_textbook
        ON textbook_chapters(textbook_id, sort_order);

      CREATE TABLE IF NOT EXISTS textbook_lessons (
        id         TEXT PRIMARY KEY,
        chapter_id TEXT NOT NULL REFERENCES textbook_chapters(id) ON DELETE CASCADE,
        title      TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        page_start INTEGER,
        page_end   INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_lessons_chapter
        ON textbook_lessons(chapter_id, sort_order);

      CREATE TABLE IF NOT EXISTS textbook_bookmarks (
        id          TEXT PRIMARY KEY,
        textbook_id TEXT NOT NULL REFERENCES textbooks(id) ON DELETE CASCADE,
        lesson_id   TEXT REFERENCES textbook_lessons(id) ON DELETE SET NULL,
        label       TEXT NOT NULL,
        location    TEXT NOT NULL,
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_bookmarks_textbook
        ON textbook_bookmarks(textbook_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS textbook_notes (
        id          TEXT PRIMARY KEY,
        textbook_id TEXT NOT NULL REFERENCES textbooks(id) ON DELETE CASCADE,
        lesson_id   TEXT REFERENCES textbook_lessons(id) ON DELETE SET NULL,
        body        TEXT NOT NULL,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notes_textbook
        ON textbook_notes(textbook_id, created_at DESC);

      -- ------------------------------------------------ exercise history
      CREATE TABLE IF NOT EXISTS exercise_history (
        id               TEXT PRIMARY KEY,
        exercise_type    TEXT NOT NULL,
        module           TEXT NOT NULL,
        user_answer      TEXT,
        expected_answer  TEXT,
        evaluation       TEXT NOT NULL DEFAULT 'pending',
        score            REAL,
        attempt_at       INTEGER NOT NULL,
        created_at       INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_exercise_attempt
        ON exercise_history(attempt_at DESC);
      CREATE INDEX IF NOT EXISTS idx_exercise_module
        ON exercise_history(module, attempt_at DESC);
    `,
  },
  {
    version: 2,
    name: "dictionary",
    sql: `
      CREATE TABLE IF NOT EXISTS dictionary_sources (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        edition      TEXT,
        version      TEXT,
        license      TEXT NOT NULL,
        license_url  TEXT,
        attribution  TEXT NOT NULL,
        url          TEXT,
        imported_at  INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS dictionary_entries (
        id                TEXT PRIMARY KEY,
        source_id         TEXT NOT NULL REFERENCES dictionary_sources(id) ON DELETE CASCADE,
        source_entry_id   TEXT NOT NULL,
        source_url        TEXT,
        headword          TEXT NOT NULL,
        headword_norm     TEXT NOT NULL,
        headword_folded   TEXT NOT NULL,
        language          TEXT NOT NULL DEFAULT 'de',
        part_of_speech    TEXT,
        pos_raw           TEXT,
        cefr_level        TEXT,
        gender            TEXT,
        article           TEXT,
        plural            TEXT,
        genitive          TEXT,
        infinitive        TEXT,
        auxiliary_verb    TEXT,
        past_participle   TEXT,
        prateritum        TEXT,
        separable         INTEGER,
        reflexive         INTEGER,
        comparative       TEXT,
        superlative       TEXT,
        ipa               TEXT,
        syllables         TEXT,
        stress            TEXT,
        audio_url         TEXT,
        audio_attribution TEXT,
        created_at        INTEGER NOT NULL,
        updated_at        INTEGER NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ux_dict_entry_source
        ON dictionary_entries(source_id, source_entry_id);
      CREATE INDEX IF NOT EXISTS idx_dict_entries_norm
        ON dictionary_entries(language, headword_norm);
      CREATE INDEX IF NOT EXISTS idx_dict_entries_folded
        ON dictionary_entries(headword_folded);
      CREATE INDEX IF NOT EXISTS idx_dict_entries_lemma
        ON dictionary_entries(headword);
      CREATE INDEX IF NOT EXISTS idx_dict_entries_pos
        ON dictionary_entries(part_of_speech);

      CREATE TABLE IF NOT EXISTS dictionary_senses (
        id              TEXT PRIMARY KEY,
        entry_id        TEXT NOT NULL REFERENCES dictionary_entries(id) ON DELETE CASCADE,
        source_sense_id TEXT,
        position        INTEGER NOT NULL DEFAULT 0,
        definition      TEXT,
        usage_label     TEXT,
        tags            TEXT,
        created_at      INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dict_senses_entry
        ON dictionary_senses(entry_id, position);

      CREATE TABLE IF NOT EXISTS dictionary_translations (
        id        TEXT PRIMARY KEY,
        sense_id  TEXT NOT NULL REFERENCES dictionary_senses(id) ON DELETE CASCADE,
        language  TEXT NOT NULL DEFAULT 'en',
        text      TEXT NOT NULL,
        text_norm TEXT NOT NULL,
        position  INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_dict_trans_norm
        ON dictionary_translations(language, text_norm);
      CREATE INDEX IF NOT EXISTS idx_dict_trans_text
        ON dictionary_translations(text);

      CREATE TABLE IF NOT EXISTS dictionary_examples (
        id          TEXT PRIMARY KEY,
        entry_id    TEXT NOT NULL REFERENCES dictionary_entries(id) ON DELETE CASCADE,
        sense_id    TEXT REFERENCES dictionary_senses(id) ON DELETE CASCADE,
        german      TEXT NOT NULL,
        english     TEXT,
        reference   TEXT,
        source_id   TEXT REFERENCES dictionary_sources(id) ON DELETE SET NULL,
        attribution TEXT,
        position    INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_dict_examples_entry
        ON dictionary_examples(entry_id);
      CREATE INDEX IF NOT EXISTS idx_dict_examples_de
        ON dictionary_examples(german);

      CREATE TABLE IF NOT EXISTS dictionary_relationships (
        id              TEXT PRIMARY KEY,
        entry_id        TEXT NOT NULL REFERENCES dictionary_entries(id) ON DELETE CASCADE,
        relation_type   TEXT NOT NULL,
        target_word     TEXT NOT NULL,
        target_entry_id TEXT REFERENCES dictionary_entries(id) ON DELETE SET NULL,
        sense_id        TEXT REFERENCES dictionary_senses(id) ON DELETE CASCADE,
        position        INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_dict_rel_entry
        ON dictionary_relationships(entry_id, relation_type);
      CREATE INDEX IF NOT EXISTS idx_dict_rel_target
        ON dictionary_relationships(target_word);

      CREATE TABLE IF NOT EXISTS dictionary_import_runs (
        id                     TEXT PRIMARY KEY,
        source_id              TEXT NOT NULL REFERENCES dictionary_sources(id) ON DELETE CASCADE,
        file_path              TEXT NOT NULL,
        status                 TEXT NOT NULL,
        records_processed      INTEGER NOT NULL DEFAULT 0,
        records_inserted       INTEGER NOT NULL DEFAULT 0,
        records_skipped        INTEGER NOT NULL DEFAULT 0,
        records_invalid        INTEGER NOT NULL DEFAULT 0,
        duplicates_detected    INTEGER NOT NULL DEFAULT 0,
        senses_inserted        INTEGER NOT NULL DEFAULT 0,
        translations_inserted  INTEGER NOT NULL DEFAULT 0,
        examples_inserted      INTEGER NOT NULL DEFAULT 0,
        relationships_inserted INTEGER NOT NULL DEFAULT 0,
        started_at             INTEGER NOT NULL,
        finished_at            INTEGER,
        error                  TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_dict_runs_started
        ON dictionary_import_runs(started_at DESC);
    `,
  },
  {
    version: 3,
    name: "dictionary_forms",
    sql: `
      -- Inflected forms taken from the source's own inflection tables, so
      -- "Häuser" resolves to "Haus" without any hand-written suffix rules.
      CREATE TABLE IF NOT EXISTS dictionary_forms (
        id          TEXT PRIMARY KEY,
        entry_id    TEXT NOT NULL REFERENCES dictionary_entries(id) ON DELETE CASCADE,
        form        TEXT NOT NULL,
        form_norm   TEXT NOT NULL,
        form_folded TEXT NOT NULL,
        tags        TEXT,
        position    INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_dict_forms_folded ON dictionary_forms(form_folded);
      CREATE INDEX IF NOT EXISTS idx_dict_forms_norm    ON dictionary_forms(form_norm);
      CREATE INDEX IF NOT EXISTS idx_dict_forms_entry   ON dictionary_forms(entry_id);
    `,
  },
  {
    version: 4,
    name: "dictionary_search_indexes",
    sql: `
      -- Joining translations to their sense during result assembly previously
      -- scanned the whole translation table.
      CREATE INDEX IF NOT EXISTS idx_dict_trans_sense
        ON dictionary_translations(sense_id);
      -- Serves English prefix lookups directly (language equality + LIKE).
      CREATE INDEX IF NOT EXISTS idx_dict_trans_lang_norm
        ON dictionary_translations(language, text_norm);
      -- Candidate set for "exact German headword" ranking.
      CREATE INDEX IF NOT EXISTS idx_dict_entries_headword_exact
        ON dictionary_entries(headword);
    `,
  },
  {
    version: 5,
    name: "vocabulary_lists",
    sql: `
      -- Saved word now points at the dictionary entry it came from. Existing
      -- rows keep NULL (nothing is deleted or rewritten) and the UI treats a
      -- missing target as "entry unavailable".
      ALTER TABLE vocabulary ADD COLUMN entry_id TEXT
        REFERENCES dictionary_entries(id) ON DELETE SET NULL;
      CREATE INDEX IF NOT EXISTS idx_vocabulary_entry ON vocabulary(entry_id);

      CREATE TABLE IF NOT EXISTS vocabulary_lists (
        id          TEXT PRIMARY KEY,
        name        TEXT NOT NULL,
        description TEXT,
        created_at  INTEGER NOT NULL,
        updated_at  INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS vocabulary_list_items (
        id            TEXT PRIMARY KEY,
        list_id       TEXT NOT NULL REFERENCES vocabulary_lists(id) ON DELETE CASCADE,
        vocabulary_id TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
        added_at      INTEGER NOT NULL
      );
      -- A word may appear at most once per list, and in any number of lists.
      CREATE UNIQUE INDEX IF NOT EXISTS ux_vocab_list_item
        ON vocabulary_list_items(list_id, vocabulary_id);
      CREATE INDEX IF NOT EXISTS idx_vocab_list_items_vocab
        ON vocabulary_list_items(vocabulary_id);

      -- Canonical learning statuses (Task 09). Values outside the set are
      -- normalised rather than dropped: no row is deleted, and no code has ever
      -- written a value outside this set, so this is a no-op on healthy data.
      UPDATE vocabulary SET learning_status = 'learning'
        WHERE learning_status NOT IN ('new','learning','difficult','mastered');
    `,
  },
  {
    version: 6,
    name: "spaced_repetition",
    sql: `
      -- Algorithm configuration actually in use (ts-fsrs / FSRS).
      CREATE TABLE IF NOT EXISTS srs_config (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        algorithm  TEXT NOT NULL,
        version    TEXT NOT NULL,
        params_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      -- One scheduling record per saved word (per user). UNIQUE is the
      -- guarantee that a word can never be scheduled twice.
      CREATE TABLE IF NOT EXISTS flashcards (
        id             TEXT PRIMARY KEY,
        vocabulary_id  TEXT NOT NULL UNIQUE REFERENCES vocabulary(id) ON DELETE CASCADE,
        state          INTEGER NOT NULL DEFAULT 0,
        due_at         INTEGER NOT NULL,
        stability      REAL NOT NULL DEFAULT 0,
        difficulty     REAL NOT NULL DEFAULT 0,
        elapsed_days   INTEGER NOT NULL DEFAULT 0,
        scheduled_days INTEGER NOT NULL DEFAULT 0,
        learning_steps INTEGER NOT NULL DEFAULT 0,
        reps           INTEGER NOT NULL DEFAULT 0,
        lapses         INTEGER NOT NULL DEFAULT 0,
        last_review_at INTEGER,
        algorithm      TEXT NOT NULL DEFAULT 'FSRS',
        created_at     INTEGER NOT NULL,
        updated_at     INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_flashcards_due ON flashcards(due_at);
      CREATE INDEX IF NOT EXISTS idx_flashcards_state ON flashcards(state);

      -- Review sessions keep their card queue so an exit mid-session loses
      -- nothing that was already submitted.
      CREATE TABLE IF NOT EXISTS review_sessions (
        id            TEXT PRIMARY KEY,
        source        TEXT NOT NULL,
        list_id       TEXT REFERENCES vocabulary_lists(id) ON DELETE SET NULL,
        card_ids      TEXT NOT NULL,
        position      INTEGER NOT NULL DEFAULT 0,
        status        TEXT NOT NULL DEFAULT 'running',
        started_at    INTEGER NOT NULL,
        finished_at   INTEGER,
        reviewed_count INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_review_sessions_started
        ON review_sessions(started_at DESC);

      -- Append-only history. Updating a flashcard never rewrites these rows.
      CREATE TABLE IF NOT EXISTS review_logs (
        id              TEXT PRIMARY KEY,
        session_id      TEXT REFERENCES review_sessions(id) ON DELETE SET NULL,
        flashcard_id    TEXT NOT NULL REFERENCES flashcards(id) ON DELETE CASCADE,
        vocabulary_id   TEXT NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
        rating          INTEGER NOT NULL,
        reviewed_at     INTEGER NOT NULL,
        prev_state      INTEGER,
        prev_due_at     INTEGER,
        prev_stability  REAL,
        next_state      INTEGER NOT NULL,
        next_due_at     INTEGER NOT NULL,
        next_stability  REAL,
        elapsed_days    INTEGER,
        scheduled_days  INTEGER,
        duration_ms     INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_review_logs_at ON review_logs(reviewed_at DESC);
      CREATE INDEX IF NOT EXISTS idx_review_logs_vocab
        ON review_logs(vocabulary_id, reviewed_at DESC);
    `,
  },
  {
    version: 7,
    name: "grammar_curriculum",
    sql: `
      -- Licensed content sources referenced by every imported row.
      CREATE TABLE IF NOT EXISTS grammar_sources (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        url          TEXT,
        license      TEXT NOT NULL,
        license_url  TEXT,
        attribution  TEXT NOT NULL,
        retrieved_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS grammar_levels (
        code        TEXT PRIMARY KEY,
        title       TEXT NOT NULL,
        description TEXT,
        sort_order  INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS grammar_categories (
        id          TEXT PRIMARY KEY,
        level_code  TEXT NOT NULL REFERENCES grammar_levels(code) ON DELETE CASCADE,
        name        TEXT NOT NULL,
        description TEXT,
        sort_order  INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_categories_level
        ON grammar_categories(level_code, sort_order);

      CREATE TABLE IF NOT EXISTS grammar_topics (
        id                TEXT PRIMARY KEY,
        category_id       TEXT NOT NULL REFERENCES grammar_categories(id) ON DELETE CASCADE,
        level_code        TEXT NOT NULL REFERENCES grammar_levels(code) ON DELETE CASCADE,
        slug              TEXT NOT NULL UNIQUE,
        name              TEXT NOT NULL,
        short_description TEXT,
        difficulty        INTEGER NOT NULL DEFAULT 1,
        -- structure_only | explained | partial
        content_status    TEXT NOT NULL DEFAULT 'structure_only',
        source_id         TEXT REFERENCES grammar_sources(id) ON DELETE SET NULL,
        sort_order        INTEGER NOT NULL DEFAULT 0,
        created_at        INTEGER NOT NULL,
        updated_at        INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_topics_level
        ON grammar_topics(level_code, sort_order);
      CREATE INDEX IF NOT EXISTS idx_grammar_topics_category
        ON grammar_topics(category_id, sort_order);

      -- English-language instruction for a topic.
      CREATE TABLE IF NOT EXISTS grammar_explanations (
        id                  TEXT PRIMARY KEY,
        topic_id            TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        language            TEXT NOT NULL DEFAULT 'en',
        english_explanation TEXT NOT NULL,
        german_terminology  TEXT,
        when_why            TEXT,
        formula             TEXT,
        conditions          TEXT,
        exceptions          TEXT,
        source_id           TEXT REFERENCES grammar_sources(id) ON DELETE SET NULL,
        created_at          INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_explanations_topic
        ON grammar_explanations(topic_id);

      CREATE TABLE IF NOT EXISTS grammar_examples (
        id          TEXT PRIMARY KEY,
        topic_id    TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        german      TEXT NOT NULL,
        english     TEXT,
        explanation TEXT,
        highlight   TEXT,
        source_id   TEXT REFERENCES grammar_sources(id) ON DELETE SET NULL,
        sort_order  INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_examples_topic
        ON grammar_examples(topic_id, sort_order);

      CREATE TABLE IF NOT EXISTS grammar_mistakes (
        id          TEXT PRIMARY KEY,
        topic_id    TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        incorrect   TEXT NOT NULL,
        correct     TEXT NOT NULL,
        explanation TEXT NOT NULL,
        rule_text   TEXT,
        source_id   TEXT REFERENCES grammar_sources(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_mistakes_topic
        ON grammar_mistakes(topic_id);

      -- prerequisite | related | overlaps
      CREATE TABLE IF NOT EXISTS grammar_topic_relations (
        id              TEXT PRIMARY KEY,
        topic_id        TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        relation_type   TEXT NOT NULL,
        target_topic_id TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_relations_topic
        ON grammar_topic_relations(topic_id, relation_type);
      CREATE UNIQUE INDEX IF NOT EXISTS ux_grammar_relations
        ON grammar_topic_relations(topic_id, relation_type, target_topic_id);

      -- Prepared for exercises / vocabulary / sentence patterns (later tasks).
      CREATE TABLE IF NOT EXISTS grammar_topic_links (
        id          TEXT PRIMARY KEY,
        topic_id    TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        target_type TEXT NOT NULL,
        target_id   TEXT NOT NULL,
        note        TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_links_topic
        ON grammar_topic_links(topic_id, target_type);
    `,
  },
  {
    version: 8,
    name: "grammar_german_terms",
    sql: `
      -- German names of the grammar concepts, so search can find "Akkusativ",
      -- "Wechselpräpositionen", "Konjunktiv II" and so on. Additive only: no
      -- existing row or column is changed.
      ALTER TABLE grammar_topics ADD COLUMN german_terms TEXT;
    `,
  },
  {
    version: 9,
    name: "grammar_exercises",
    sql: `
      -- Exercise content. Kept separate from evaluation logic: the row stores
      -- the verified prompt, its accepted answers and the source it came from.
      CREATE TABLE IF NOT EXISTS grammar_exercises (
        id               TEXT PRIMARY KEY,
        topic_id         TEXT NOT NULL REFERENCES grammar_topics(id) ON DELETE CASCADE,
        exercise_type    TEXT NOT NULL,
        difficulty       INTEGER NOT NULL DEFAULT 1,
        instruction      TEXT NOT NULL,
        context          TEXT,
        prompt           TEXT NOT NULL,
        prompt_language  TEXT NOT NULL DEFAULT 'de',
        options_json     TEXT,
        answer_key_json  TEXT NOT NULL,
        explanation      TEXT,
        hints_json       TEXT,
        source_id        TEXT REFERENCES grammar_sources(id) ON DELETE SET NULL,
        source_ref       TEXT,
        sort_order       INTEGER NOT NULL DEFAULT 0,
        created_at       INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_grammar_exercises_topic
        ON grammar_exercises(topic_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_grammar_exercises_type
        ON grammar_exercises(exercise_type);

      -- Per-topic mastery, recomputed inside the same transaction as the
      -- attempt so the stored status can never drift from the attempt log.
      CREATE TABLE IF NOT EXISTS grammar_mastery (
        topic_id            TEXT PRIMARY KEY REFERENCES grammar_topics(id) ON DELETE CASCADE,
        exercises_total     INTEGER NOT NULL DEFAULT 0,
        exercises_attempted INTEGER NOT NULL DEFAULT 0,
        exercises_correct   INTEGER NOT NULL DEFAULT 0,
        attempts            INTEGER NOT NULL DEFAULT 0,
        correct             INTEGER NOT NULL DEFAULT 0,
        incorrect           INTEGER NOT NULL DEFAULT 0,
        hints_used          INTEGER NOT NULL DEFAULT 0,
        accuracy            REAL NOT NULL DEFAULT 0,
        status              TEXT NOT NULL DEFAULT 'not_started',
        mastered_at         INTEGER,
        updated_at          INTEGER NOT NULL
      );

      -- Grammar attempts reuse the shared exercise log and extend it with the
      -- fields the mastery rules need.
      ALTER TABLE exercise_history ADD COLUMN exercise_id TEXT
        REFERENCES grammar_exercises(id) ON DELETE SET NULL;
      ALTER TABLE exercise_history ADD COLUMN topic_id TEXT;
      ALTER TABLE exercise_history ADD COLUMN hints_used INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE exercise_history ADD COLUMN difficulty INTEGER;
      ALTER TABLE exercise_history ADD COLUMN repeated_mistake INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX IF NOT EXISTS idx_exercise_history_topic
        ON exercise_history(topic_id, attempt_at DESC);
    `,
  },
  {
    version: 10,
    name: "sentence_patterns",
    sql: `
      CREATE TABLE IF NOT EXISTS pattern_sources (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        url          TEXT,
        license      TEXT NOT NULL,
        license_url  TEXT,
        attribution  TEXT NOT NULL,
        retrieved_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pattern_categories (
        id           TEXT PRIMARY KEY,
        slug         TEXT NOT NULL UNIQUE,
        name         TEXT NOT NULL,
        description  TEXT,
        sort_order   INTEGER NOT NULL DEFAULT 0,
        -- Curriculum-level default; the source does not state CEFR levels.
        default_cefr TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pattern_categories_sort
        ON pattern_categories(sort_order);

      CREATE TABLE IF NOT EXISTS sentence_patterns (
        id                 TEXT PRIMARY KEY,
        category_id        TEXT NOT NULL REFERENCES pattern_categories(id) ON DELETE CASCADE,
        cefr_level         TEXT,
        -- curriculum_default | source
        level_source       TEXT NOT NULL DEFAULT 'curriculum_default',
        title              TEXT NOT NULL,
        purpose            TEXT,
        context_of_use     TEXT,
        german_template    TEXT NOT NULL,
        english_explanation TEXT,
        register           TEXT,
        slots_json         TEXT,
        variants_json      TEXT,
        mistakes_json      TEXT,
        audio_json         TEXT,
        source_id          TEXT REFERENCES pattern_sources(id) ON DELETE SET NULL,
        source_ref         TEXT,
        -- source_verified | generated
        verification       TEXT NOT NULL DEFAULT 'source_verified',
        sort_order         INTEGER NOT NULL DEFAULT 0,
        created_at         INTEGER NOT NULL,
        updated_at         INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sentence_patterns_category
        ON sentence_patterns(category_id, sort_order);
      CREATE INDEX IF NOT EXISTS idx_sentence_patterns_cefr
        ON sentence_patterns(cefr_level);
      CREATE INDEX IF NOT EXISTS idx_sentence_patterns_verify
        ON sentence_patterns(verification);

      CREATE TABLE IF NOT EXISTS pattern_examples (
        id          TEXT PRIMARY KEY,
        pattern_id  TEXT NOT NULL REFERENCES sentence_patterns(id) ON DELETE CASCADE,
        german      TEXT NOT NULL,
        english     TEXT,
        position    INTEGER NOT NULL DEFAULT 0,
        source_id   TEXT REFERENCES pattern_sources(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pattern_examples_pattern
        ON pattern_examples(pattern_id, position);

      CREATE TABLE IF NOT EXISTS pattern_relations (
        id                TEXT PRIMARY KEY,
        pattern_id        TEXT NOT NULL REFERENCES sentence_patterns(id) ON DELETE CASCADE,
        relation_type     TEXT NOT NULL,
        target_pattern_id TEXT NOT NULL REFERENCES sentence_patterns(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ux_pattern_relations
        ON pattern_relations(pattern_id, relation_type, target_pattern_id);
      CREATE INDEX IF NOT EXISTS idx_pattern_relations_target
        ON pattern_relations(target_pattern_id);

      CREATE TABLE IF NOT EXISTS pattern_grammar_links (
        id          TEXT PRIMARY KEY,
        pattern_id  TEXT NOT NULL REFERENCES sentence_patterns(id) ON DELETE CASCADE,
        topic_slug  TEXT NOT NULL,
        note        TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ux_pattern_grammar_links
        ON pattern_grammar_links(pattern_id, topic_slug);
      CREATE INDEX IF NOT EXISTS idx_pattern_grammar_topic
        ON pattern_grammar_links(topic_slug);
    `,
  },
  {
    version: 11,
    name: "pattern_practice",
    sql: `
      -- Sentence-construction practice attempts, recorded in the shared
      -- exercise log but tagged with the pattern they belong to.
      ALTER TABLE exercise_history ADD COLUMN pattern_id TEXT;
      -- Stable key of the derived practice exercise (not a grammar_exercises
      -- row, so it cannot use that foreign key).
      ALTER TABLE exercise_history ADD COLUMN exercise_ref TEXT;
      CREATE INDEX IF NOT EXISTS idx_exercise_history_pattern
        ON exercise_history(pattern_id, attempt_at DESC);

      CREATE TABLE IF NOT EXISTS pattern_mastery (
        pattern_id         TEXT PRIMARY KEY REFERENCES sentence_patterns(id) ON DELETE CASCADE,
        exercises_total    INTEGER NOT NULL DEFAULT 0,
        attempts           INTEGER NOT NULL DEFAULT 0,
        correct            INTEGER NOT NULL DEFAULT 0,
        incorrect          INTEGER NOT NULL DEFAULT 0,
        repeated_mistakes  INTEGER NOT NULL DEFAULT 0,
        accuracy           REAL NOT NULL DEFAULT 0,
        status             TEXT NOT NULL DEFAULT 'not_started',
        practiced_at       INTEGER,
        mastered_at        INTEGER,
        updated_at         INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pattern_mastery_status
        ON pattern_mastery(status);
    `,
  },
  {
    version: 12,
    name: "learning_sessions",
    sql: `
      -- One row per learning session (Writing & Listening sections now, other
      -- modules later). The feedback_json and evaluation columns stay empty
      -- until a real evaluator exists — nothing is scored artificially.
      CREATE TABLE IF NOT EXISTS learning_sessions (
        id                TEXT PRIMARY KEY,
        section           TEXT NOT NULL,
        cefr_level        TEXT NOT NULL,
        status            TEXT NOT NULL DEFAULT 'not_started',
        started_at        INTEGER NOT NULL,
        completed_at      INTEGER,
        updated_at        INTEGER NOT NULL,
        item_count        INTEGER NOT NULL DEFAULT 0,
        completed_count   INTEGER NOT NULL DEFAULT 0,
        correct_count     INTEGER NOT NULL DEFAULT 0,
        score             REAL,
        duration_seconds  INTEGER NOT NULL DEFAULT 0,
        config_json       TEXT,
        feedback_json     TEXT,
        source_ref        TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_learning_sessions_section
        ON learning_sessions(section, started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_learning_sessions_status
        ON learning_sessions(status);

      -- Per-item submissions inside a session (text answers, transcripts,
      -- responses). Future AI/speech results land in evaluation + feedback_json.
      CREATE TABLE IF NOT EXISTS session_submissions (
        id            TEXT PRIMARY KEY,
        session_id    TEXT NOT NULL REFERENCES learning_sessions(id) ON DELETE CASCADE,
        position      INTEGER NOT NULL DEFAULT 0,
        prompt        TEXT,
        submission    TEXT,
        expected      TEXT,
        evaluation    TEXT NOT NULL DEFAULT 'not_evaluated',
        score         REAL,
        feedback_json TEXT,
        hints_used    INTEGER NOT NULL DEFAULT 0,
        duration_ms   INTEGER,
        created_at    INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_session_submissions_session
        ON session_submissions(session_id, position);
    `,
  },
  {
    version: 13,
    name: "story_writing",
    sql: `
      -- A writing exercise: either a predefined template or a user-authored
      -- brief. Content only — how it is evaluated lives elsewhere.
      CREATE TABLE IF NOT EXISTS writing_exercises (
        id                TEXT PRIMARY KEY,
        cefr_level        TEXT NOT NULL,
        topic             TEXT NOT NULL,
        task_type         TEXT NOT NULL,
        grammar_focus     TEXT,
        target_vocabulary TEXT,
        min_words         INTEGER,
        max_words         INTEGER,
        instructions      TEXT,
        template_key      TEXT,
        source            TEXT NOT NULL DEFAULT 'template',
        created_at        INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_writing_exercises_level
        ON writing_exercises(cefr_level);

      -- One submission: the learner's text plus (when available) the AI
      -- evaluation. Everything is preserved even if evaluation fails.
      CREATE TABLE IF NOT EXISTS writing_submissions (
        id               TEXT PRIMARY KEY,
        exercise_id      TEXT NOT NULL REFERENCES writing_exercises(id) ON DELETE CASCADE,
        session_id       TEXT REFERENCES learning_sessions(id) ON DELETE SET NULL,
        original_text    TEXT NOT NULL,
        word_count       INTEGER NOT NULL DEFAULT 0,
        char_count       INTEGER NOT NULL DEFAULT 0,
        status           TEXT NOT NULL DEFAULT 'draft',
        submitted_at     INTEGER,
        evaluated_at     INTEGER,
        provider         TEXT,
        model            TEXT,
        overall_score    REAL,
        categories_json  TEXT,
        summary_json     TEXT,
        lessons_json     TEXT,
        corrections_json TEXT,
        corrected_text   TEXT,
        error            TEXT,
        created_at       INTEGER NOT NULL,
        updated_at       INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_writing_submissions_exercise
        ON writing_submissions(exercise_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_writing_submissions_status
        ON writing_submissions(status);
      CREATE INDEX IF NOT EXISTS idx_writing_submissions_submitted
        ON writing_submissions(submitted_at DESC);
    `,
  },
  {
    version: 14,
    name: "audio_dictation",
    sql: `
      -- One row per dictation exercise instance. The exercise_ref column is
      -- derived deterministically from the dictionary entry, so the replay
      -- counter survives restarts and cannot be reset by restarting a session.
      CREATE TABLE IF NOT EXISTS dictation_attempts (
        id                     TEXT PRIMARY KEY,
        exercise_ref           TEXT NOT NULL UNIQUE,
        entry_id               TEXT NOT NULL,
        cefr_level             TEXT NOT NULL,
        difficulty             INTEGER NOT NULL DEFAULT 1,
        play_count             INTEGER NOT NULL DEFAULT 0,
        status                 TEXT NOT NULL DEFAULT 'in_progress',
        submission             TEXT,
        accuracy               REAL,
        spelling_accuracy      REAL,
        punctuation_accuracy   REAL,
        capitalization_accuracy REAL,
        word_count             INTEGER,
        differences_json       TEXT,
        feedback_json          TEXT,
        corrected_text         TEXT,
        error                  TEXT,
        started_at             INTEGER NOT NULL,
        submitted_at           INTEGER,
        updated_at             INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_dictation_attempts_status
        ON dictation_attempts(status);
      CREATE INDEX IF NOT EXISTS idx_dictation_attempts_started
        ON dictation_attempts(started_at DESC);
      CREATE INDEX IF NOT EXISTS idx_dictation_attempts_entry
        ON dictation_attempts(entry_id);
    `,
  },
  {
    version: 15,
    name: "question_answer",
    sql: `
      -- A Q&A practice session: the learner's chosen level and lifecycle.
      CREATE TABLE IF NOT EXISTS qa_sessions (
        id           TEXT PRIMARY KEY,
        cefr_level   TEXT NOT NULL,
        status       TEXT NOT NULL DEFAULT 'in_progress',
        position     INTEGER NOT NULL DEFAULT 0,
        question_count INTEGER NOT NULL DEFAULT 0,
        started_at   INTEGER NOT NULL,
        finished_at  INTEGER,
        updated_at   INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_qa_sessions_status
        ON qa_sessions(status, started_at DESC);

      -- One answer per question. The AI evaluation is stored as structured
      -- JSON; when evaluation is unavailable the answer is still preserved.
      CREATE TABLE IF NOT EXISTS qa_attempts (
        id               TEXT PRIMARY KEY,
        session_id       TEXT NOT NULL REFERENCES qa_sessions(id) ON DELETE CASCADE,
        position         INTEGER NOT NULL DEFAULT 0,
        question         TEXT NOT NULL,
        question_ref     TEXT NOT NULL,
        topic            TEXT,
        reference_json   TEXT,
        answer           TEXT NOT NULL,
        status           TEXT NOT NULL DEFAULT 'submitted',
        evaluation_json  TEXT,
        score            REAL,
        grammar_json     TEXT,
        lessons_json     TEXT,
        cefr_level       TEXT NOT NULL,
        repeated_mistake INTEGER NOT NULL DEFAULT 0,
        error            TEXT,
        created_at       INTEGER NOT NULL,
        evaluated_at     INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_qa_attempts_session
        ON qa_attempts(session_id, position);
      CREATE INDEX IF NOT EXISTS idx_qa_attempts_status
        ON qa_attempts(status);
      CREATE INDEX IF NOT EXISTS idx_qa_attempts_created
        ON qa_attempts(created_at DESC);
    `,
  },
  {
    version: 16,
    name: "pronunciation_training",
    sql: `
      CREATE TABLE IF NOT EXISTS pronunciation_sources (
        id           TEXT PRIMARY KEY,
        name         TEXT NOT NULL,
        url          TEXT,
        license      TEXT NOT NULL,
        license_url  TEXT,
        attribution  TEXT NOT NULL,
        retrieved_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS pronunciation_topics (
        id          TEXT PRIMARY KEY,
        category    TEXT NOT NULL,
        level       TEXT,
        slug        TEXT NOT NULL UNIQUE,
        name        TEXT NOT NULL,
        kind        TEXT NOT NULL,
        difficulty  INTEGER NOT NULL DEFAULT 1,
        sort_order  INTEGER NOT NULL DEFAULT 0,
        source_id   TEXT REFERENCES pronunciation_sources(id) ON DELETE SET NULL,
        created_at  INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pron_topics_category
        ON pronunciation_topics(category, sort_order);
      CREATE INDEX IF NOT EXISTS idx_pron_topics_level
        ON pronunciation_topics(level);

      CREATE TABLE IF NOT EXISTS pronunciation_entries (
        id                    TEXT PRIMARY KEY,
        topic_id              TEXT NOT NULL REFERENCES pronunciation_topics(id) ON DELETE CASCADE,
        symbol                TEXT NOT NULL,
        ipa                   TEXT,
        ipa_variants          TEXT,
        syllables             TEXT,
        stress                INTEGER,
        phonetic_explanation  TEXT,
        tongue                TEXT,
        lips                  TEXT,
        jaw                   TEXT,
        teeth                 TEXT,
        airflow               TEXT,
        voicing               TEXT,
        airflow_type          TEXT,
        learner_mistakes      TEXT,
        regional              TEXT,
        difficulty            INTEGER NOT NULL DEFAULT 1,
        cefr                  TEXT,
        verified              INTEGER NOT NULL DEFAULT 0,
        source_id             TEXT REFERENCES pronunciation_sources(id) ON DELETE SET NULL,
        created_at            INTEGER NOT NULL,
        updated_at            INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pron_entries_topic
        ON pronunciation_entries(topic_id);
      CREATE INDEX IF NOT EXISTS idx_pron_entries_symbol
        ON pronunciation_entries(symbol);
      CREATE INDEX IF NOT EXISTS idx_pron_entries_ipa
        ON pronunciation_entries(ipa);
      CREATE INDEX IF NOT EXISTS idx_pron_entries_cefr
        ON pronunciation_entries(cefr);

      CREATE TABLE IF NOT EXISTS pronunciation_examples (
        id         TEXT PRIMARY KEY,
        entry_id   TEXT NOT NULL REFERENCES pronunciation_entries(id) ON DELETE CASCADE,
        german     TEXT NOT NULL,
        english    TEXT,
        position   INTEGER NOT NULL DEFAULT 0,
        source_id  TEXT REFERENCES pronunciation_sources(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pron_examples_entry
        ON pronunciation_examples(entry_id);

      CREATE TABLE IF NOT EXISTS pronunciation_audio (
        id           TEXT PRIMARY KEY,
        entry_id     TEXT NOT NULL REFERENCES pronunciation_entries(id) ON DELETE CASCADE,
        url          TEXT NOT NULL,
        attribution  TEXT,
        source_id    TEXT REFERENCES pronunciation_sources(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pron_audio_entry
        ON pronunciation_audio(entry_id);

      CREATE TABLE IF NOT EXISTS pronunciation_contrasts (
        id              TEXT PRIMARY KEY,
        entry_id        TEXT NOT NULL REFERENCES pronunciation_entries(id) ON DELETE CASCADE,
        label           TEXT NOT NULL,
        target_entry_id TEXT REFERENCES pronunciation_entries(id) ON DELETE SET NULL,
        note            TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_pron_contrasts_entry
        ON pronunciation_contrasts(entry_id);

      CREATE TABLE IF NOT EXISTS pronunciation_relations (
        id             TEXT PRIMARY KEY,
        entry_id       TEXT NOT NULL REFERENCES pronunciation_entries(id) ON DELETE CASCADE,
        relation_type  TEXT NOT NULL,
        target_topic_id TEXT REFERENCES pronunciation_topics(id) ON DELETE SET NULL
      );
      CREATE INDEX IF NOT EXISTS idx_pron_relations_entry
        ON pronunciation_relations(entry_id);

      -- Pronunciation entries ↔ imported dictionary vocabulary.
      CREATE TABLE IF NOT EXISTS pronunciation_vocabulary (
        id                 TEXT PRIMARY KEY,
        entry_id           TEXT NOT NULL REFERENCES pronunciation_entries(id) ON DELETE CASCADE,
        dictionary_entry_id TEXT NOT NULL REFERENCES dictionary_entries(id) ON DELETE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS ux_pron_vocab
        ON pronunciation_vocabulary(entry_id, dictionary_entry_id);
      CREATE INDEX IF NOT EXISTS idx_pron_vocab_dictionary
        ON pronunciation_vocabulary(dictionary_entry_id);
    `,
  },
];

export interface MigrationLog {
  info: (message: string) => void;
  warn: (message: string) => void;
}

const checksumOf = (sql: string): string =>
  createHash("sha256").update(sql.trim()).digest("hex");

/**
 * Applies every migration that has not been recorded yet.
 * Idempotent: calling it on an up-to-date database does nothing.
 */
export function runMigrations(
  sqlite: Database,
  log: MigrationLog = { info: console.log, warn: console.warn },
): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      checksum   TEXT NOT NULL,
      applied_at INTEGER NOT NULL
    );
  `);

  const applied = new Map<number, { name: string; checksum: string }>();
  for (const row of sqlite
    .prepare("SELECT version, name, checksum FROM schema_migrations")
    .all() as Array<{ version: number; name: string; checksum: string }>) {
    applied.set(row.version, { name: row.name, checksum: row.checksum });
  }

  for (const migration of migrations) {
    const previous = applied.get(migration.version);
    const checksum = checksumOf(migration.sql);

    if (previous) {
      if (previous.checksum !== checksum) {
        log.warn(
          `[db] migration ${migration.version} (${migration.name}) changed after it was ` +
            `applied; skipping it so existing data is never rewritten. ` +
            `Add a new migration instead.`,
        );
      }
      continue;
    }

    const startedAt = Date.now();
    log.info(`[db] applying migration ${migration.version} (${migration.name})`);
    try {
      sqlite.exec("BEGIN");
      sqlite.exec(migration.sql);
      sqlite
        .prepare(
          "INSERT INTO schema_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)",
        )
        .run(migration.version, migration.name, checksum, Date.now());
      sqlite.exec("COMMIT");
    } catch (error) {
      try {
        sqlite.exec("ROLLBACK");
      } catch {
        /* the transaction was already unwound */
      }
      throw new MigrationError(migration.version, migration.name, { cause: error });
    }
    log.info(
      `[db] applied migration ${migration.version} (${migration.name}) in ${Date.now() - startedAt}ms`,
    );
  }
}

/** Current schema version, or 0 for an empty database. */
export function getSchemaVersion(sqlite: Database): number {
  try {
    const row = sqlite
      .prepare("SELECT MAX(version) AS version FROM schema_migrations")
      .get() as { version: number | null };
    return row?.version ?? 0;
  } catch {
    return 0;
  }
}
