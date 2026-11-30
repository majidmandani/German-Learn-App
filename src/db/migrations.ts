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
