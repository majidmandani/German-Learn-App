import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import * as tables from "./schema";
import type { MigrationLog } from "./migrations";
import { getSchemaVersion as getSchemaVersionRaw, runMigrations } from "./migrations";
import { DatabaseInitializationError } from "./errors";
import { ensureDatabaseDirectory, resolveDatabasePath } from "./path";

export * from "./errors";
export { migrations } from "./migrations";

export type AppDatabase = BetterSQLite3Database<typeof tables>;

interface Handle {
  sqlite: Database.Database;
  db: AppDatabase;
  filePath: string;
}

let handle: Handle | null = null;

export interface InitializeOptions {
  /** Explicit database file. Defaults to the OS application-data location. */
  filePath?: string;
  log?: MigrationLog;
}

/**
 * Opens (or reuses) the local database and applies pending migrations.
 *
 * Called lazily on first use so the schema is guaranteed to exist before any
 * repository runs, and so build-time rendering never touches the user's data.
 * Safe to call repeatedly — it is idempotent.
 */
export function initializeDatabase(options: InitializeOptions = {}): AppDatabase {
  if (handle && (!options.filePath || options.filePath === handle.filePath)) {
    return handle.db;
  }
  if (handle) closeDatabase();

  const filePath = options.filePath ?? resolveDatabasePath();
  let sqlite: Database.Database | null = null;

  try {
    ensureDatabaseDirectory(filePath);
    sqlite = new Database(filePath);

    // Durability + relationship safety for a single-user local database.
    sqlite.pragma("journal_mode = WAL");
    sqlite.pragma("foreign_keys = ON");
    sqlite.pragma("busy_timeout = 5000");

    runMigrations(sqlite, options.log);

    const db = drizzle(sqlite, { schema: tables });
    handle = { sqlite, db, filePath };
    return db;
  } catch (error) {
    try {
      sqlite?.close();
    } catch {
      /* nothing to clean up */
    }
    handle = null;
    // The underlying message may contain a filesystem path; keep it in the log
    // only, and hand callers a stable, non-sensitive description.
    console.error("[db] initialization failed:", error);
    throw new DatabaseInitializationError(
      "The local database could not be opened. Check that the application data folder is writable.",
      { cause: error },
    );
  }
}

/** The application database, initializing it on first access. */
export function getDb(): AppDatabase {
  return initializeDatabase();
}

/** Closes the connection and clears the singleton (used by tests and shutdown). */
export function closeDatabase(): void {
  if (!handle) return;
  try {
    handle.sqlite.close();
  } catch {
    /* already closed */
  }
  handle = null;
}

/** Resolved database file path, whether or not it has been opened yet. */
export function getDatabaseFilePath(): string {
  return handle?.filePath ?? resolveDatabasePath();
}

/** True when a connection is currently open (diagnostics only). */
export function isDatabaseOpen(): boolean {
  return handle !== null;
}

let transactionDepth = 0;

/**
 * Runs `fn` inside a single SQLite transaction.
 *
 * - Commits on success, rolls back on any thrown error, leaving no partial
 *   writes behind.
 * - Re-entrant: a nested call joins the open transaction instead of opening a
 *   second one, so repositories can compose safely.
 * - Synchronous by design: better-sqlite3 is a synchronous driver, so `fn`
 *   must not be awaited. Repositories therefore keep their public API async
 *   while doing the writes synchronously inside this boundary.
 */
export function withTransaction<T>(fn: (db: AppDatabase) => T): T {
  if (!handle) initializeDatabase();
  const current = handle as Handle;

  if (transactionDepth > 0) return fn(current.db);

  transactionDepth += 1;
  try {
    current.sqlite.exec("BEGIN");
    try {
      const result = fn(current.db);
      current.sqlite.exec("COMMIT");
      return result;
    } catch (error) {
      try {
        current.sqlite.exec("ROLLBACK");
      } catch {
        /* transaction already unwound */
      }
      throw error;
    }
  } finally {
    transactionDepth -= 1;
  }
}

/** Current schema version (0 when no database has been opened yet). */
export function getSchemaVersion(): number {
  if (!handle) return 0;
  return getSchemaVersionRaw(handle.sqlite);
}

/** Ensures the file exists on disk without exposing the handle. */
export function databaseFileExists(): boolean {
  try {
    return fs.existsSync(getDatabaseFilePath()) || path.basename(getDatabaseFilePath()) === ":memory:";
  } catch {
    return false;
  }
}
