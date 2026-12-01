import type { IntervalPreview } from "./fsrs";

/**
 * Review DTOs shared by the server repository and the client UI.
 *
 * Kept in `core` so components can import them without pulling the database
 * driver into the browser bundle (same rule as `searchTypes` / `entryTypes`).
 */

export type ReviewSource =
  | "all"
  | "favorites"
  | "list"
  | "difficult"
  | "new"
  | "due"
  | "overdue"
  | "entry";

export interface ReviewCardView {
  flashcardId: string;
  vocabularyId: string;
  entryId: string | null;
  german: string;
  article: string | null;
  ipa: string | null;
  wordType: string | null;
  english: string | null;
  meanings: string[];
  state: number;
  stateLabel: string;
  dueAt: string;
  lastReviewAt: string | null;
  reps: number;
  lapses: number;
  stability: number;
  difficulty: number;
  preview: IntervalPreview[];
  example: { german: string; english: string | null } | null;
  grammar: {
    plural: string | null;
    auxiliary: string | null;
    pastParticiple: string | null;
  };
  audioUrl: string | null;
}

export interface SessionSummary {
  id: string;
  source: string;
  status: string;
  total: number;
  position: number;
  reviewedCount: number;
  startedAt: string;
  finishedAt: string | null;
}

export interface SessionView {
  session: SessionSummary;
  card: ReviewCardView | null;
  completed: boolean;
}

export interface ReviewStats {
  dueToday: number;
  overdue: number;
  newCards: number;
  reviewedToday: number;
  totalScheduled: number;
  totalVocabulary: number;
  dueByDay: Array<{ date: string; count: number }>;
}

export interface ReviewHistory {
  totalReviews: number;
  reviewsToday: number;
  streakDays: number;
  /** (Hard + Good + Easy) ÷ total reviews; null when nothing was reviewed. */
  retentionRate: number | null;
  againCount: number;
  ratingCounts: Record<string, number>;
  daily: Array<{ date: string; count: number }>;
}

export interface AnswerResult {
  session: SessionSummary;
  card: ReviewCardView | null;
  completed: boolean;
  nextDueAt: string;
  nextIntervalLabel: string;
}
