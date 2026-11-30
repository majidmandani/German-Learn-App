/**
 * Persistence errors.
 *
 * Messages are safe to surface: they describe what failed, never the contents
 * of a record or any credential.
 */

export class DatabaseInitializationError extends Error {
  readonly code = "DB_INIT_FAILED";
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "DatabaseInitializationError";
  }
}

export class MigrationError extends Error {
  readonly code = "DB_MIGRATION_FAILED";
  readonly version: number;
  constructor(version: number, name: string, options?: { cause?: unknown }) {
    super(`Migration ${version} (${name}) failed and was rolled back`, options);
    this.name = "MigrationError";
    this.version = version;
  }
}

export class ValidationError extends Error {
  readonly code = "VALIDATION_FAILED";
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export class NotFoundError extends Error {
  readonly code = "NOT_FOUND";
  constructor(resource: string, id: string) {
    super(`${resource} not found: ${id}`);
    this.name = "NotFoundError";
  }
}

/** True when an error is safe to show to a user verbatim. */
export function isSafePersistenceError(error: unknown): boolean {
  return (
    error instanceof ValidationError ||
    error instanceof NotFoundError ||
    error instanceof MigrationError ||
    error instanceof DatabaseInitializationError
  );
}
