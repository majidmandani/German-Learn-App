import type { DashboardData } from "@/core/dashboard/types";

/**
 * Dashboard data provider (server-only).
 *
 * The persistence layer described in Task 01 — `vocabulary`, `srs_cards`,
 * `exercise_attempts`, `activity_log`, `study_sessions`, `entity_progress` —
 * does not exist yet, so there is nothing to read.
 *
 * This provider therefore returns the documented EMPTY dataset. It must never
 * return sample numbers or sample history: an empty dashboard is the truthful
 * state, and the UI renders explicit empty states for it.
 *
 * When the tables land, this function is the single place to change:
 *   vocabulary  → count of `vocabulary` rows for the profile
 *   streak      → consecutive days derived from `activity_log` / `daily_stats`
 *   exercises   → count of `exercise_attempts`
 *   studyTime   → summed duration from `study_sessions`
 *   continue    → latest row per module from the module tables
 *   activity    → newest rows from `activity_log`
 */
export async function getDashboardData(): Promise<DashboardData> {
  return EMPTY_DASHBOARD_DATA;
}

export const EMPTY_DASHBOARD_DATA: DashboardData = {
  level: null,
  summary:
    "No learning activity recorded yet. Open any module below to start building your German.",
  stats: {
    vocabulary: {
      value: null,
      unit: "words",
      hint: "Tracking begins with your first saved word",
    },
    streak: {
      value: null,
      unit: "days",
      hint: "Tracking begins with your first study session",
    },
    exercises: {
      value: null,
      hint: "Tracking begins with your first submitted exercise",
    },
    studyTime: {
      value: null,
      format: "duration",
      hint: "Tracking begins with your first study session",
    },
  },
  continueItems: [],
  activity: [],
};
