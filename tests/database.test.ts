import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { resolveDatabasePath } from "@/db/path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  closeDatabase,
  DatabaseInitializationError,
  getDatabaseFilePath,
  getSchemaVersion,
  getDb,
  initializeDatabase,
  isDatabaseOpen,
  MigrationError,
  migrations,
  withTransaction,
} from "@/db";
import { settingsRepo } from "@/data/repositories/settingsRepo";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";
import { sql } from "drizzle-orm";

describe("database initialization", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => {
    testDb.cleanup();
  });

  it("creates the database file in the supplied location", () => {
    expect(fs.existsSync(testDb.filePath)).toBe(true);
    expect(getDatabaseFilePath()).toBe(testDb.filePath);
    expect(isDatabaseOpen()).toBe(true);
  });

  it("creates every initial table", () => {
    const db = getDb();
    const tables = db
      .all(sql`SELECT name FROM sqlite_master WHERE type = 'table'`) as Array<{
      name: string;
    }>;
    const names = tables.map((row) => row.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "schema_migrations",
        "settings",
        "vocabulary",
        "vocabulary_meanings",
        "vocabulary_examples",
        "learning_progress",
        "learning_activity",
        "textbooks",
        "textbook_chapters",
        "textbook_lessons",
        "textbook_bookmarks",
        "textbook_notes",
        "exercise_history",
      ]),
    );
  });

  it("creates indexes for frequently queried fields", () => {
    const db = getDb();
    const indexes = db
      .all(sql`SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'`) as Array<{
      name: string;
    }>;
    const names = indexes.map((row) => row.name);

    expect(names).toEqual(
      expect.arrayContaining([
        "idx_vocabulary_german",
        "idx_activity_occurred",
        "idx_exercise_attempt",
        "idx_progress_module",
        "idx_textbooks_status",
      ]),
    );
  });

  it("records the schema version", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
  });

  it("is idempotent — initialising again changes nothing", () => {
    expect(() => initializeDatabase()).not.toThrow();
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(isDatabaseOpen()).toBe(true);
  });

  it("reports a non-sensitive error for an inaccessible location", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "deutschwerk-blocked-"));
    const blocker = path.join(directory, "blocker");
    fs.writeFileSync(blocker, "not a directory");

    expect(() =>
      initializeDatabase({ filePath: path.join(blocker, "nested", "app.db") }),
    ).toThrow(DatabaseInitializationError);

    closeDatabase();
    fs.rmSync(directory, { recursive: true, force: true });
  });
});

describe("database location", () => {
  const saved = {
    APP_DATA_DIR: process.env.APP_DATA_DIR,
    DEUTSCHWERK_DB_PATH: process.env.DEUTSCHWERK_DB_PATH,
    XDG_DATA_HOME: process.env.XDG_DATA_HOME,
  };

  afterEach(() => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("treats blank environment overrides as unset", () => {
    // `.env` ships `XDG_DATA_HOME=""` etc. A plain `??` keeps the empty string
    // and the database silently lands inside the project directory.
    process.env.APP_DATA_DIR = "";
    process.env.DEUTSCHWERK_DB_PATH = "";
    process.env.XDG_DATA_HOME = "";

    const resolved = resolveDatabasePath();
    expect(path.isAbsolute(resolved)).toBe(true);
    expect(resolved.startsWith(process.cwd() + path.sep)).toBe(false);
    expect(resolved.endsWith(path.join("deutschwerk", "deutschwerk.db"))).toBe(true);
  });

  it("honours an explicit override when it is non-blank", () => {
    process.env.DEUTSCHWERK_DB_PATH = path.join(os.tmpdir(), "explicit.db");
    expect(resolveDatabasePath()).toBe(path.join(os.tmpdir(), "explicit.db"));
  });
});

describe("database persistence", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => {
    testDb.cleanup();
  });

  it("keeps data across an application restart", async () => {
    await settingsRepo.set("learning.level", "A2");
    closeDatabase();

    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(await settingsRepo.get("learning.level")).toBe("A2");
  });

  it("survives repeated restarts without duplicating migrations", async () => {
    await settingsRepo.set("app.language", "en");
    reopenDatabase(testDb.filePath);
    reopenDatabase(testDb.filePath);

    const versions = getDb().all(sql`SELECT version FROM schema_migrations`) as Array<{
      version: number;
    }>;
    expect(versions).toHaveLength(migrations.length);
    expect(new Set(versions.map((row) => row.version)).size).toBe(versions.length);
    expect(await settingsRepo.get("app.language")).toBe("en");
  });
});

describe("migrations", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => {
    testDb.cleanup();
  });

  it("preserves existing user data when migrations are re-run", async () => {
    await settingsRepo.set("learning.dailyGoalMinutes", 30);
    const versionBefore = getSchemaVersion();

    // Simulates a startup on an already-migrated database.
    closeDatabase();
    initializeDatabase({ filePath: testDb.filePath, log: { info: () => {}, warn: () => {} } });

    expect(getSchemaVersion()).toBe(versionBefore);
    expect(await settingsRepo.get("learning.dailyGoalMinutes")).toBe(30);
  });

  it("never drops or rewrites tables it has already applied", () => {
    const db = getDb();
    db.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('x', '1', 0)`);

    closeDatabase();
    initializeDatabase({ filePath: testDb.filePath, log: { info: () => {}, warn: () => {} } });

    const rows = getDb().all(sql`SELECT key FROM settings`) as Array<{ key: string }>;
    expect(rows.map((row) => row.key)).toContain("x");
  });

  it("rolls a failing migration back without recording it", () => {
    const db = getDb();
    const before = getSchemaVersion();

    expect(() =>
      withTransaction((tx) => {
        tx.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('rollback', '1', 0)`);
        throw new Error("boom");
      }),
    ).toThrow("boom");

    const rows = getDb().all(sql`SELECT key FROM settings`) as Array<{ key: string }>;
    expect(rows.find((row) => row.key === "rollback")).toBeUndefined();
    expect(getSchemaVersion()).toBe(before);
    expect(db).toBeDefined();
  });
});

describe("transactions", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => {
    testDb.cleanup();
  });

  it("commits when the callback succeeds", () => {
    withTransaction((tx) => {
      tx.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('committed', '1', 0)`);
    });

    const rows = getDb().all(sql`SELECT key FROM settings`) as Array<{ key: string }>;
    expect(rows.map((row) => row.key)).toContain("committed");
  });

  it("rolls back every write when the callback throws", () => {
    expect(() =>
      withTransaction((tx) => {
        tx.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('a', '1', 0)`);
        tx.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('b', '1', 0)`);
        throw new Error("failure after two inserts");
      }),
    ).toThrow("failure after two inserts");

    const rows = getDb().all(sql`SELECT key FROM settings`) as Array<{ key: string }>;
    expect(rows).toHaveLength(0);
  });

  it("supports nesting by joining the outer transaction", () => {
    expect(() =>
      withTransaction(() => {
        withTransaction((tx) => {
          tx.run(sql`INSERT INTO settings (key, value, updated_at) VALUES ('nested', '1', 0)`);
        });
        throw new Error("outer fails");
      }),
    ).toThrow("outer fails");

    const rows = getDb().all(sql`SELECT key FROM settings`) as Array<{ key: string }>;
    expect(rows).toHaveLength(0);
  });
});

describe("database errors", () => {
  it("does not expose the filesystem path in the public error message", () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), "deutschwerk-blocked-"));
    const blocker = path.join(directory, "blocker");
    fs.writeFileSync(blocker, "not a directory");

    try {
      initializeDatabase({ filePath: path.join(blocker, "nested", "app.db") });
      throw new Error("expected initialization to fail");
    } catch (error) {
      expect(error).toBeInstanceOf(DatabaseInitializationError);
      expect((error as Error).message).not.toContain(blocker);
      expect((error as Error).message).not.toContain(directory);
    } finally {
      closeDatabase();
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("exposes MigrationError as a typed failure", () => {
    expect(new MigrationError(2, "demo")).toMatchObject({ code: "DB_MIGRATION_FAILED", version: 2 });
  });
});
