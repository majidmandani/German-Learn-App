import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { closeDatabase, initializeDatabase } from "@/db";

const QUIET = { info: () => {}, warn: () => {} };

export interface TestDatabase {
  filePath: string;
  /** Closes the connection and deletes the temporary directory. */
  cleanup: () => void;
}

/**
 * Creates a throwaway database in the OS temp directory and points the
 * application singleton at it. Never touches the real user database.
 */
export function createTestDatabase(): TestDatabase {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "deutschwerk-test-"));
  const filePath = path.join(directory, "test.db");

  closeDatabase();
  initializeDatabase({ filePath, log: QUIET });

  return {
    filePath,
    cleanup: () => {
      closeDatabase();
      fs.rmSync(directory, { recursive: true, force: true });
    },
  };
}

/** Simulates an application restart against the same file. */
export function reopenDatabase(filePath: string): void {
  closeDatabase();
  initializeDatabase({ filePath, log: QUIET });
}
