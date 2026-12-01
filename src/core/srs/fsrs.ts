import {
  FSRS,
  FSRSVersion,
  Rating,
  State,
  createEmptyCard,
  default_enable_fuzz,
  default_enable_short_term,
  default_learning_steps,
  default_maximum_interval,
  default_relearning_steps,
  default_request_retention,
  default_w,
  type Card,
  type Grade,
  type ReviewLog,
} from "ts-fsrs";

/**
 * Spaced-repetition scheduling.
 *
 * Algorithm: **FSRS** (Free Spaced Repetition Scheduler) via the established
 * TypeScript implementation `ts-fsrs` (npm, v5.4.x). Nothing here is hand
 * written — this module only adapts the library's types to the application's
 * persistence shape, so scheduling stays out of the UI and out of the DB layer.
 *
 * Configuration recorded at runtime in `srs_config`:
 *   algorithm = "FSRS"
 *   version   = FSRSVersion (the library's FSRS algorithm version)
 *   params    = the library defaults (request retention, maximum interval,
 *               w[], enable_fuzz, enable_short_term, learning steps)
 */

export { FSRSVersion, Rating, State };
export type { Card, Grade, ReviewLog };

export const SRS_ALGORITHM = "FSRS";

/** FSRS rating values as stored in `review_logs.rating`. */
export const RATINGS = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const;
export type ReviewRating = (typeof RATINGS)[number];

export const RATING_LABELS: Record<ReviewRating, string> = {
  [Rating.Again]: "Again",
  [Rating.Hard]: "Hard",
  [Rating.Good]: "Good",
  [Rating.Easy]: "Easy",
};

export const STATE_LABELS: Record<number, string> = {
  [State.New]: "New",
  [State.Learning]: "Learning",
  [State.Review]: "Review",
  [State.Relearning]: "Relearning",
};

let scheduler: FSRS | null = null;

export function getScheduler(): FSRS {
  if (!scheduler) scheduler = new FSRS({});
  return scheduler;
}

/** A brand-new card, due immediately. */
export function newCard(now: Date = new Date()): Card {
  return createEmptyCard(now);
}

export interface ReviewOutcome {
  card: Card;
  log: ReviewLog;
}

/** Applies one rating and returns the next memory state plus the review log. */
export function reviewCard(
  card: Card,
  rating: ReviewRating,
  now: Date = new Date(),
): ReviewOutcome {
  const result = getScheduler().next(card, now, rating);
  return { card: result.card, log: result.log };
}

export interface IntervalPreview {
  rating: ReviewRating;
  due: Date;
  /** Whole days until the next review, 0 when it stays due today. */
  days: number;
}

/** What each rating would do to this card — used on the rating buttons. */
export function previewIntervals(card: Card, now: Date = new Date()): IntervalPreview[] {
  const preview = getScheduler().repeat(card, now);
  return RATINGS.map((rating) => {
    const item = preview[rating];
    const ms = item.card.due.getTime() - now.getTime();
    return {
      rating,
      due: item.card.due,
      days: Math.max(0, Math.round(ms / 86_400_000)),
    };
  });
}

/** Human interval label: "in 12 min", "today", "in 3 days", "overdue by 2 days". */
export function formatInterval(due: Date, now: Date = new Date()): string {
  const diff = due.getTime() - now.getTime();
  if (diff <= 0) {
    const overdueBy = Math.abs(diff);
    if (overdueBy < 3_600_000) return "due now";
    const hours = Math.round(overdueBy / 3_600_000);
    if (hours < 24) return `overdue by ${hours} hour${hours === 1 ? "" : "s"}`;
    const days = Math.round(overdueBy / 86_400_000);
    return `overdue by ${days} day${days === 1 ? "" : "s"}`;
  }
  const minutes = Math.round(diff / 60_000);
  if (minutes < 60) return `in ${Math.max(1, minutes)} min`;
  const hours = Math.round(diff / 3_600_000);
  if (hours < 24) return `in ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.round(diff / 86_400_000);
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

/** Serialises the library's defaults so the stored config is auditable. */
export function currentConfig(): {
  algorithm: string;
  version: string;
  params: Record<string, unknown>;
} {
  // The library's own defaults — recorded so a stored schedule can always be
  // explained by the exact algorithm version and parameters that produced it.
  return {
    algorithm: SRS_ALGORITHM,
    version: FSRSVersion,
    params: {
      request_retention: default_request_retention,
      maximum_interval: default_maximum_interval,
      w: default_w,
      enable_fuzz: default_enable_fuzz,
      enable_short_term: default_enable_short_term,
      default_learning_steps: default_learning_steps,
      default_relearning_steps: default_relearning_steps,
    },
  };
}

/** FSRS card → the flat shape stored in `flashcards`. */
export function cardToRow(card: Card) {
  return {
    state: card.state,
    dueAt: card.due,
    stability: card.stability,
    difficulty: card.difficulty,
    elapsedDays: card.elapsed_days,
    scheduledDays: card.scheduled_days,
    learningSteps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    lastReviewAt: card.last_review ?? null,
    updatedAt: new Date(),
  };
}

/** `flashcards` row → an FSRS card. */
export function rowToCard(row: {
  state: number;
  dueAt: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  learningSteps: number;
  reps: number;
  lapses: number;
  lastReviewAt: Date | null;
}): Card {
  return {
    state: row.state as State,
    due: row.dueAt,
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsedDays,
    scheduled_days: row.scheduledDays,
    learning_steps: row.learningSteps,
    reps: row.reps,
    lapses: row.lapses,
    last_review: row.lastReviewAt ?? undefined,
  };
}
