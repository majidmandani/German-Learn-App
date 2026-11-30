import { randomUUID } from "node:crypto";
import { ValidationError } from "@/db/errors";

/** Application-generated id — safe to create offline and merge later. */
export const newId = (): string => randomUUID();

export const now = (): Date => new Date();

export function requireString(value: unknown, field: string, max = 500): string {
  if (typeof value !== "string") {
    throw new ValidationError(`${field} must be a string`);
  }
  const trimmed = value.trim();
  if (!trimmed) throw new ValidationError(`${field} is required`);
  if (trimmed.length > max) {
    throw new ValidationError(`${field} must be at most ${max} characters`);
  }
  return trimmed;
}

export function optionalString(
  value: unknown,
  field: string,
  max = 2000,
): string | null {
  if (value === undefined || value === null || value === "") return null;
  return requireString(value, field, max);
}

export function requireEnum<T extends string>(
  value: unknown,
  field: string,
  allowed: readonly T[],
): T {
  if (typeof value !== "string" || !(allowed as readonly string[]).includes(value)) {
    throw new ValidationError(
      `${field} must be one of: ${allowed.join(", ")}`,
    );
  }
  return value as T;
}

export function optionalBoolean(value: unknown, field: string): boolean {
  if (value === undefined || value === null) return false;
  if (typeof value !== "boolean") {
    throw new ValidationError(`${field} must be a boolean`);
  }
  return value;
}

export function optionalNonNegativeNumber(
  value: unknown,
  field: string,
): number | null {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new ValidationError(`${field} must be a non-negative number`);
  }
  return value;
}

export function requireLimit(value: unknown, fallback = 50, max = 200): number {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new ValidationError("limit must be a positive integer");
  }
  return Math.min(value, max);
}

/** Strips LIKE wildcards so user input cannot broaden a search. */
export function sanitizeSearchTerm(value: string): string {
  return value.replace(/[\\%_]/g, " ").trim();
}
