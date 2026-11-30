import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { settings } from "@/db/schema";
import { now, optionalString, requireString } from "./shared";

/**
 * Typed access to the `settings` table (key/value, JSON-encoded values).
 * Secrets are deliberately absent: API keys are never stored here.
 */
export const SETTINGS_KEYS = {
  appLanguage: "app.language",
  appTheme: "app.theme",
  learningLevel: "learning.level",
  dailyGoalMinutes: "learning.dailyGoalMinutes",
  audioVolume: "audio.volume",
  audioSpeed: "audio.speed",
  audioAutoPlay: "audio.autoPlay",
  aiProvider: "ai.provider",
  aiModel: "ai.model",
} as const;

export type SettingsKey = (typeof SETTINGS_KEYS)[keyof typeof SETTINGS_KEYS];

/** Keys that must contain a non-empty string when present. */
const STRING_KEYS = new Set<string>([
  SETTINGS_KEYS.appLanguage,
  SETTINGS_KEYS.appTheme,
  SETTINGS_KEYS.learningLevel,
  SETTINGS_KEYS.aiProvider,
  SETTINGS_KEYS.aiModel,
]);

export const settingsRepo = {
  /** Returns the stored value, or null when the key has never been set. */
  async get<T = unknown>(key: string): Promise<T | null> {
    const normalized = requireString(key, "key", 120);
    const rows = await getDb()
      .select()
      .from(settings)
      .where(eq(settings.key, normalized))
      .limit(1);

    if (rows.length === 0) return null;
    try {
      return JSON.parse(rows[0].value) as T;
    } catch {
      // A corrupted entry must not take the app down.
      return null;
    }
  },

  async set(key: string, value: unknown): Promise<void> {
    const normalized = requireString(key, "key", 120);
    if (STRING_KEYS.has(normalized) && typeof value === "string") {
      optionalString(value, `settings.${normalized}`, 200);
    }
    const encoded = JSON.stringify(value ?? null);
    const timestamp = now();

    getDb()
      .insert(settings)
      .values({ key: normalized, value: encoded, updatedAt: timestamp })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value: encoded, updatedAt: timestamp },
      })
      .run();
  },

  async getAll(): Promise<Record<string, unknown>> {
    const rows = await getDb().select().from(settings);
    const result: Record<string, unknown> = {};
    for (const row of rows) {
      try {
        result[row.key] = JSON.parse(row.value);
      } catch {
        result[row.key] = null;
      }
    }
    return result;
  },

  async remove(key: string): Promise<boolean> {
    const normalized = requireString(key, "key", 120);
    const result = getDb().delete(settings).where(eq(settings.key, normalized)).run();
    return Number(result.changes ?? 0) > 0;
  },
};
