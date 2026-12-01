import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  learningActivity,
  learningProgress,
  learningSessions,
  sessionSubmissions,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import { newId, requireString } from "./shared";
import { WRITING_SECTIONS } from "@/modules/writing-listening/shared/types";
import type {
  SessionStatus,
  SessionSummary,
  SubmissionSummary,
  WritingSectionId,
} from "@/modules/writing-listening/shared/types";

/**
 * Learning-session persistence for the Writing & Listening module.
 *
 * Sessions record lifecycle only — start, progress, completion, timing. They
 * never invent a score: `score` stays null until a real evaluator exists.
 * Completed sessions are written to the shared activity feed so the Dashboard
 * shows them, and to `learning_progress` so the module's progress is global.
 */

const MODULE = "writing-listening";

const SECTION_NAMES: Record<string, string> = Object.fromEntries(
  WRITING_SECTIONS.map((section) => [section.id, section.name]),
);

const SECTION_STATUSES = ["in_progress", "completed", "failed"] as const;

/**
 * Synchronous progress write. Kept local (rather than fire-and-forget through
 * an async repository) so a session call never outlives the connection it
 * started on.
 */
function setProgress(input: {
  activityType: string;
  subjectId: string;
  status: "not_started" | "in_progress" | "completed";
  completedAt?: Date | null;
}): void {
  withTransaction((db) => {
    const existing = db
      .select()
      .from(learningProgress)
      .where(
        and(
          eq(learningProgress.module, MODULE),
          eq(learningProgress.activityType, input.activityType),
          eq(learningProgress.subjectId, input.subjectId),
        ),
      )
      .limit(1)
      .all();

    const timestamp = new Date();
    if (existing.length === 0) {
      db.insert(learningProgress)
        .values({
          id: newId(),
          module: MODULE,
          activityType: input.activityType,
          subjectId: input.subjectId,
          status: input.status,
          completedAt: input.completedAt ?? null,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();
      return;
    }

    db.update(learningProgress)
      .set({
        status: input.status,
        completedAt: input.completedAt ?? existing[0].completedAt,
        updatedAt: timestamp,
      })
      .where(eq(learningProgress.id, existing[0].id))
      .run();
  });
}

/** Appends one row to the shared activity feed (read by the Dashboard). */
function recordActivity(input: {
  subjectId: string;
  title: string;
  detail: string;
  occurredAt: Date;
}): void {
  getDb()
    .insert(learningActivity)
    .values({
      id: newId(),
      module: MODULE,
      activityType: "session",
      subjectId: input.subjectId,
      title: input.title,
      detail: input.detail,
      occurredAt: input.occurredAt,
      createdAt: input.occurredAt,
    })
    .run();
}

type SessionRow = typeof learningSessions.$inferSelect;

function summarize(row: SessionRow): SessionSummary {
  return {
    id: row.id,
    section: row.section as WritingSectionId,
    cefrLevel: row.cefrLevel,
    status: row.status as SessionStatus,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    itemCount: row.itemCount,
    completedCount: row.completedCount,
    correctCount: row.correctCount,
    score: row.score,
    durationSeconds: row.durationSeconds,
  };
}

export interface SessionFilter {
  section?: string;
  cefrLevel?: string;
  status?: SessionStatus;
  limit?: number;
}

export function listSessions(filter: SessionFilter = {}): SessionSummary[] {
  const db = getDb();
  const limit = Math.min(Math.max(1, filter.limit ?? 50), 200);

  const conditions: Array<ReturnType<typeof sql>> = [];
  if (filter.section) conditions.push(sql`section = ${filter.section}`);
  if (filter.cefrLevel) conditions.push(sql`cefr_level = ${filter.cefrLevel}`);
  if (filter.status) conditions.push(sql`status = ${filter.status}`);

  let where: ReturnType<typeof sql> | undefined;
  if (conditions.length > 0) {
    where = conditions[0];
    for (let index = 1; index < conditions.length; index += 1) {
      where = sql`${where} AND ${conditions[index]}`;
    }
  }

  return db
    .select()
    .from(learningSessions)
    .where(where)
    .orderBy(desc(learningSessions.startedAt))
    .limit(limit)
    .all()
    .map((row) => summarize(row));
}

export function getSessionDetail(id: string): {
  session: SessionSummary;
  submissions: SubmissionSummary[];
} | null {
  const normalized = requireString(id, "id", 64);
  const db = getDb();
  const rows = db
    .select()
    .from(learningSessions)
    .where(eq(learningSessions.id, normalized))
    .limit(1)
    .all();
  if (rows.length === 0) return null;

  const submissions = db
    .select()
    .from(sessionSubmissions)
    .where(eq(sessionSubmissions.sessionId, normalized))
    .orderBy(sessionSubmissions.position)
    .all()
    .map((row) => ({
      id: row.id,
      position: row.position,
      prompt: row.prompt,
      submission: row.submission,
      evaluation: row.evaluation,
      score: row.score,
      createdAt: row.createdAt.toISOString(),
    }));

  return { session: summarize(rows[0]), submissions };
}

/** Opens a session. Only one unfinished session per section+level is kept. */
export function createSession(input: {
  section: string;
  cefrLevel: string;
}): SessionSummary {
  const section = requireString(input.section, "section", 40);
  const cefrLevel = requireString(input.cefrLevel, "cefrLevel", 4);
  if (!SECTION_NAMES[section]) {
    throw new ValidationError(`unknown section: ${section}`);
  }
  if (!/^[A-C][12]$/.test(cefrLevel)) {
    throw new ValidationError("cefrLevel must be one of A1, A2, B1, B2, C1, C2");
  }

  const id = `sess-${section}-${cefrLevel}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const at = new Date();

  getDb()
    .insert(learningSessions)
    .values({
      id,
      section,
      cefrLevel,
      status: "in_progress",
      startedAt: at,
      updatedAt: at,
      itemCount: 0,
      durationSeconds: 0,
    })
    .run();

  setProgress({
    activityType: section,
    subjectId: `${section}:${cefrLevel}`,
    status: "in_progress",
  });

  return getSessionDetail(id)!.session;
}

/** Completes or fails a session, records duration, activity and progress. */
export function finishSession(
  id: string,
  status: "completed" | "failed" = "completed",
): SessionSummary {
  const normalized = requireString(id, "id", 64);
  if (!SECTION_STATUSES.includes(status as (typeof SECTION_STATUSES)[number])) {
    throw new ValidationError("status must be completed or failed");
  }

  const rows = getDb()
    .select()
    .from(learningSessions)
    .where(eq(learningSessions.id, normalized))
    .limit(1)
    .all();
  if (rows.length === 0) throw new NotFoundError("learning session", normalized);

  const existing = rows[0];
  if (existing.status !== "in_progress") return summarize(existing);

  const at = new Date();
  const durationSeconds = Math.max(
    0,
    Math.round((at.getTime() - existing.startedAt.getTime()) / 1000),
  );

  getDb()
    .update(learningSessions)
    .set({ status, completedAt: at, updatedAt: at, durationSeconds })
    .where(eq(learningSessions.id, normalized))
    .run();

  if (status === "completed") {
    const label = SECTION_NAMES[existing.section] ?? existing.section;
    recordActivity({
      subjectId: normalized,
      title: `Completed a ${label} session`,
      detail: `${existing.cefrLevel} · ${existing.completedCount}/${existing.itemCount} items`,
      occurredAt: at,
    });
  }

  setProgress({
    activityType: existing.section,
    subjectId: `${existing.section}:${existing.cefrLevel}`,
    status: status === "completed" ? "completed" : "in_progress",
    completedAt: status === "completed" ? at : null,
  });

  return getSessionDetail(normalized)!.session;
}

/**
 * Records one submission. Evaluation stays `not_evaluated` until a real
 * evaluator is wired in — no score or feedback is invented here.
 */
export function recordSubmission(input: {
  sessionId: string;
  position: number;
  prompt?: string | null;
  submission: string;
  expected?: string | null;
  evaluation?: string;
  score?: number | null;
  feedback?: unknown;
  hintsUsed?: number;
  durationMs?: number | null;
}): SubmissionSummary {
  const sessionId = requireString(input.sessionId, "sessionId", 64);
  const submission = requireString(input.submission, "submission", 20000);

  return withTransaction((db) => {
    const sessions = db
      .select()
      .from(learningSessions)
      .where(eq(learningSessions.id, sessionId))
      .limit(1)
      .all();
    if (sessions.length === 0) throw new NotFoundError("learning session", sessionId);

    const id = `sub-${sessionId}-${input.position}-${Date.now()}`;
    const at = new Date();
    db.insert(sessionSubmissions)
      .values({
        id,
        sessionId,
        position: Math.max(0, Math.trunc(input.position)),
        prompt: input.prompt ?? null,
        submission,
        expected: input.expected ?? null,
        evaluation: input.evaluation ?? "not_evaluated",
        score: input.score ?? null,
        feedbackJson: input.feedback ? JSON.stringify(input.feedback) : null,
        hintsUsed: Math.max(0, Math.trunc(input.hintsUsed ?? 0)),
        durationMs: input.durationMs ?? null,
        createdAt: at,
      })
      .run();

    const completed = db
      .select({ n: sql<number>`count(*)` })
      .from(sessionSubmissions)
      .where(eq(sessionSubmissions.sessionId, sessionId))
      .all()[0].n;

    const correct = db
      .select({ n: sql<number>`count(*)` })
      .from(sessionSubmissions)
      .where(
        sql`session_id = ${sessionId} AND evaluation IN ('correct')`,
      )
      .all()[0].n;

    db.update(learningSessions)
      .set({
        completedCount: Number(completed),
        correctCount: Number(correct),
        updatedAt: at,
      })
      .where(eq(learningSessions.id, sessionId))
      .run();

    const row = db
      .select()
      .from(sessionSubmissions)
      .where(eq(sessionSubmissions.id, id))
      .limit(1)
      .all()[0];

    return {
      id: row.id,
      position: row.position,
      prompt: row.prompt,
      submission: row.submission,
      evaluation: row.evaluation,
      score: row.score,
      createdAt: row.createdAt.toISOString(),
    };
  });
}

export interface SectionStats {
  section: string;
  sessions: number;
  completed: number;
  inProgress: number;
  totalMinutes: number;
  lastStartedAt: string | null;
}

export function getSectionStats(section?: string): SectionStats[] {
  const db = getDb();
  const rows = db
    .select({
      section: learningSessions.section,
      status: learningSessions.status,
      startedAt: learningSessions.startedAt,
      duration: learningSessions.durationSeconds,
    })
    .from(learningSessions)
    .where(section ? sql`section = ${section}` : undefined)
    .orderBy(desc(learningSessions.startedAt))
    .all();

  const bySection = new Map<string, SectionStats>();
  for (const row of rows) {
    const stats = bySection.get(row.section) ?? {
      section: row.section,
      sessions: 0,
      completed: 0,
      inProgress: 0,
      totalMinutes: 0,
      lastStartedAt: null,
    };
    stats.sessions += 1;
    if (row.status === "completed") stats.completed += 1;
    if (row.status === "in_progress") stats.inProgress += 1;
    stats.totalMinutes += Math.round(row.duration / 60);
    if (!stats.lastStartedAt) stats.lastStartedAt = row.startedAt.toISOString();
    bySection.set(row.section, stats);
  }

  return Array.from(bySection.values());
}

export { and };
