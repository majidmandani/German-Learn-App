/**
 * Writing & Listening module DTOs.
 *
 * Dependency-free so components can import them without pulling the database
 * driver into the browser bundle (same rule as the other `*Types` modules).
 */

export type WritingSectionId = "story" | "dictation" | "qa";

export type SessionStatus = "not_started" | "in_progress" | "completed" | "failed";

export interface WritingSection {
  id: WritingSectionId;
  name: string;
  description: string;
  /** What a session in this section will do once the engine exists. */
  plannedActivity: string;
}

export const WRITING_SECTIONS: WritingSection[] = [
  {
    id: "story",
    name: "Story Writing",
    description:
      "Practice writing German texts and receive detailed corrections.",
    plannedActivity: "Write a German text at your level and get a corrected version with explanations.",
  },
  {
    id: "dictation",
    name: "Audio Dictation",
    description:
      "Listen to spoken German and transcribe what you hear.",
    plannedActivity: "Listen to a sentence and type exactly what was said.",
  },
  {
    id: "qa",
    name: "Question & Answer",
    description:
      "Answer German questions in writing or optionally through speech.",
    plannedActivity: "Read a German question and answer it in writing.",
  },
];

export interface SessionSummary {
  id: string;
  section: WritingSectionId;
  cefrLevel: string;
  status: SessionStatus;
  startedAt: string;
  completedAt: string | null;
  itemCount: number;
  completedCount: number;
  correctCount: number;
  /** Null until a real evaluator exists — never a fabricated score. */
  score: number | null;
  durationSeconds: number;
}

export interface SubmissionSummary {
  id: string;
  position: number;
  prompt: string | null;
  submission: string | null;
  evaluation: string;
  score: number | null;
  createdAt: string;
}

export interface SessionDetail {
  session: SessionSummary;
  submissions: SubmissionSummary[];
}

export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const SESSION_STATUS_LABELS: Record<SessionStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
  failed: "Failed",
};

export const SESSION_STATUS_TONES: Record<
  SessionStatus,
  "neutral" | "accent" | "success" | "error"
> = {
  not_started: "neutral",
  in_progress: "accent",
  completed: "success",
  failed: "error",
};
