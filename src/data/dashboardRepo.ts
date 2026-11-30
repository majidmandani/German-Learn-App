import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { exerciseHistory, learningActivity, learningProgress, vocabulary } from "@/db/schema";
import type {
  ActivityEvent,
  DashboardData,
  LearningKind,
} from "@/core/dashboard/types";
import { activityRepo } from "./repositories/activityRepo";
import { SETTINGS_KEYS, settingsRepo } from "./repositories/settingsRepo";

/**
 * Dashboard statistics, read from the local database.
 *
 * Every number here comes from a real table; nothing is estimated or seeded.
 * Metrics whose tables have no rows yet report `null` so the UI shows an
 * explicit "not tracked" state rather than a fabricated zero.
 */

const EMPTY_SUMMARY =
  "No learning activity recorded yet. Open any module below to start building your German.";

const MODULE_KINDS: Record<string, LearningKind> = {
  dictionary: "vocabulary",
  pronunciation: "pronunciation",
  "writing-listening": "exercise",
  textbooks: "textbook",
  grammar: "grammar",
};

const ACTIVITY_KINDS: Record<string, LearningKind> = {
  vocabulary: "vocabulary",
  word: "vocabulary",
  grammar: "grammar",
  lesson: "grammar",
  textbook: "textbook",
  reading: "textbook",
  pronunciation: "pronunciation",
  speaking: "pronunciation",
  listening: "exercise",
  writing: "exercise",
  exercise: "exercise",
};

function kindFor(module: string, activityType: string): LearningKind {
  return (
    MODULE_KINDS[module] ??
    ACTIVITY_KINDS[activityType] ??
    "exercise"
  );
}

const dayKey = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

/**
 * Consecutive local days with at least one recorded activity.
 * If today has no activity yet but yesterday does, yesterday still counts, so
 * a streak is not lost during the day.
 */
function computeStreak(): number {
  const rows = getDb().all(sql`
    SELECT DISTINCT strftime('%Y-%m-%d', occurred_at / 1000, 'unixepoch', 'localtime') AS day
    FROM learning_activity
    ORDER BY day DESC
    LIMIT 400
  `) as Array<{ day: string }>;

  if (rows.length === 0) return 0;
  const days = new Set(rows.map((row) => row.day));

  const today = new Date();
  let cursor = days.has(dayKey(today)) ? today : null;
  if (!cursor) {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    cursor = days.has(dayKey(yesterday)) ? yesterday : null;
  }
  if (!cursor) return 0;

  let streak = 0;
  const probe = new Date(cursor);
  while (days.has(dayKey(probe))) {
    streak += 1;
    probe.setDate(probe.getDate() - 1);
  }
  return streak;
}

const countOf = (table: typeof vocabulary | typeof exerciseHistory | typeof learningActivity): number => {
  const rows = getDb().select({ total: sql<number>`count(*)` }).from(table).all();
  return Number(rows[0]?.total ?? 0);
};

export async function getDashboardData(): Promise<DashboardData> {
  const activityCount = countOf(learningActivity);
  const streak = computeStreak();

  const storedLevel = await settingsRepo.get<string>(SETTINGS_KEYS.learningLevel);
  const level = typeof storedLevel === "string" && storedLevel.trim() ? storedLevel.trim() : null;

  const studyRows = getDb()
    .select({ total: sql<number>`coalesce(sum(time_spent_seconds), 0)` })
    .from(learningProgress)
    .all();
  const studyMinutes = Math.round(Number(studyRows[0]?.total ?? 0) / 60);

  const vocabularyCount = countOf(vocabulary);
  const exerciseCount = countOf(exerciseHistory);

  const recent = await activityRepo.listRecent(8);
  const activity: ActivityEvent[] = recent.map((row) => ({
    id: row.id,
    kind: kindFor(row.module, row.activityType),
    title: row.title,
    detail: row.detail ?? undefined,
    occurredAt: row.occurredAt.toISOString(),
  }));

  const summary =
    activityCount === 0
      ? EMPTY_SUMMARY
      : [
          streak > 0 ? `You are on a ${streak}-day streak.` : null,
          `${activityCount} learning ${activityCount === 1 ? "event" : "events"} recorded.`,
        ]
          .filter(Boolean)
          .join(" ");

  return {
    level,
    summary,
    stats: {
      // `value: 0` only when the table genuinely holds nothing; the vocabulary
      // and exercise tables exist, so zero here means "nothing learned yet".
      vocabulary: {
        value: vocabularyCount,
        unit: "words",
        hint:
          vocabularyCount === 0
            ? "Save your first word from the Dictionary"
            : "Words stored in your personal vocabulary",
      },
      streak: {
        value: streak,
        unit: "days",
        hint:
          streak === 0
            ? "Study today to start a streak"
            : "Consecutive days with recorded activity",
      },
      exercises: {
        value: exerciseCount,
        hint:
          exerciseCount === 0
            ? "Complete your first exercise to count it"
            : "Attempts recorded across all modules",
      },
      studyTime: {
        value: studyMinutes,
        format: "duration",
        hint:
          studyMinutes === 0
            ? "Time is recorded once modules track sessions"
            : "Total time spent in recorded sessions",
      },
    },
    // Resumable state (unfinished lesson, last textbook position…) has no
    // table yet, so this stays honestly empty rather than reusing the feed.
    continueItems: [],
    activity,
  };
}

/** Convenience for tests and diagnostics. */
export async function getActivityFeed(limit = 8): Promise<ActivityEvent[]> {
  const rows = await activityRepo.listRecent(limit);
  return rows.map((row) => ({
    id: row.id,
    kind: kindFor(row.module, row.activityType),
    title: row.title,
    detail: row.detail ?? undefined,
    occurredAt: row.occurredAt.toISOString(),
  }));
}

export const __internal = { computeStreak, kindFor, dayKey };
