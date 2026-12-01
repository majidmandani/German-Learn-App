import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * Where the local database file lives.
 *
 * The database must never be written into the installation directory or the
 * project directory, so it resolves to the platform's conventional per-user
 * application-data directory (Task 01, docs/foundation/02-architecture.md):
 *
 *   Windows  %APPDATA%\Deutschwerk\deutschwerk.db
 *   macOS    ~/Library/Application Support/Deutschwerk/deutschwerk.db
 *   Linux    $XDG_DATA_HOME/deutschwerk/deutschwerk.db  (~/.local/share/…)
 *
 * Overrides, in order:
 *   DEUTSCHWERK_DB_PATH  explicit file (tests, CI, portable installs)
 *   APP_DATA_DIR         explicit directory (Electron `userData`, sandbox)
 */
export const APP_NAME = "Deutschwerk";
export const DATABASE_FILENAME = "deutschwerk.db";

/**
 * Reads an environment variable, treating missing **and blank** values as unset.
 *
 * `.env` files frequently contain `XDG_DATA_HOME=""` / `APP_DATA_DIR=""`.
 * A plain `??` would keep the empty string (it is not null), producing a
 * relative path and silently writing the database into the project directory.
 */
function env(name: string): string | undefined {
  const value = process.env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveAppDataDir(): string {
  const override = env("APP_DATA_DIR");
  if (override) return override;

  const home = os.homedir();
  switch (process.platform) {
    case "win32":
      return path.join(
        env("APPDATA") ?? path.join(home, "AppData", "Roaming"),
        APP_NAME,
      );
    case "darwin":
      return path.join(home, "Library", "Application Support", APP_NAME);
    default:
      return path.join(
        env("XDG_DATA_HOME") ?? path.join(home, ".local", "share"),
        "deutschwerk",
      );
  }
}

export function resolveDatabasePath(): string {
  const explicit = env("DEUTSCHWERK_DB_PATH");
  if (explicit) return explicit;
  return path.join(resolveAppDataDir(), DATABASE_FILENAME);
}

/** Creates the containing directory if needed. Safe to call repeatedly. */
export function ensureDatabaseDirectory(filePath: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
}
