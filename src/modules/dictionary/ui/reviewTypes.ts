/**
 * Client-side aliases for the review DTOs.
 *
 * Components import from here so the browser bundle never reaches the
 * persistence layer; the shapes are re-exported from `@/core/srs/reviewTypes`.
 */
export type {
  AnswerResult,
  ReviewCardView,
  ReviewHistory,
  ReviewSource,
  ReviewStats,
  SessionSummary,
  SessionView,
} from "@/core/srs/reviewTypes";

export interface SrsConfigView {
  algorithm: string;
  version: string;
  params: Record<string, unknown>;
}
