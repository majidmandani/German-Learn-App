/**
 * Dashboard data model.
 *
 * These interfaces are the contract between the future progress/persistence
 * systems and the dashboard UI. Nothing here knows how the numbers are
 * produced, and the UI never invents them: a metric that is not tracked yet
 * is `null`, never a placeholder number.
 */

/** Shared vocabulary for the kinds of learning event the app records. */
export type LearningKind =
  | "vocabulary"
  | "grammar"
  | "exercise"
  | "textbook"
  | "pronunciation";

export type StatFormat = "number" | "duration";

export interface DashboardStat {
  /** `null` means "not tracked yet" — render an explicit empty state, not 0. */
  value: number | null;
  /** Suffix shown next to the value, e.g. "words", "days". */
  unit?: string;
  /** `duration` formats the value as minutes → "1h 05m". */
  format?: StatFormat;
  /** Supporting line under the value. */
  hint: string;
}

export interface DashboardStats {
  vocabulary: DashboardStat;
  streak: DashboardStat;
  exercises: DashboardStat;
  studyTime: DashboardStat;
}

/** One resumable item in the "Continue learning" section. */
export interface ContinueItem {
  id: string;
  kind: LearningKind;
  title: string;
  subtitle?: string;
  /** Destination to resume at. Absent when the item cannot be resumed yet. */
  href?: string;
  /** ISO-8601 timestamp of when the item was last touched. */
  updatedAt?: string;
}

/** One entry in the "Recent activity" feed. */
export interface ActivityEvent {
  id: string;
  kind: LearningKind;
  title: string;
  detail?: string;
  /** ISO-8601 timestamp of when the event happened. */
  occurredAt: string;
}

/** Everything the dashboard renders. Produced by `@/data`, never by the UI. */
export interface DashboardData {
  /** German proficiency level (CEFR), or null when the learner has none yet. */
  level: string | null;
  /** Short description of the learner's current activity. */
  summary: string;
  stats: DashboardStats;
  /** Most recent resumable activity, newest first. */
  continueItems: ContinueItem[];
  /** Most recent recorded events, newest first. */
  activity: ActivityEvent[];
}
