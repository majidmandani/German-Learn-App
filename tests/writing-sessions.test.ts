import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations, ValidationError } from "@/db";
import { learningSessions, learningProgress, learningActivity, sessionSubmissions } from "@/db/schema";
import {
  createSession,
  finishSession,
  getSessionDetail,
  getSectionStats,
  listSessions,
  recordSubmission,
} from "@/data/repositories/learningSessionRepo";
import { WRITING_SECTIONS, CEFR_LEVELS, SESSION_STATUS_LABELS } from "@/modules/writing-listening/shared/types";
import { UNAVAILABLE_EVALUATOR, UNAVAILABLE_SPEECH, CapabilityUnavailableError } from "@/modules/writing-listening/shared/services";
import { NAV_ITEMS } from "@/app/(app)/navigation";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

describe("module structure and navigation", () => {
  it("exposes the Writing & Listening destination in the navigation", () => {
    const entry = NAV_ITEMS.find((item) => item.href === "/writing-listening");
    expect(entry).toBeDefined();
    expect(entry!.label).toBe("Writing & Listening");
    expect(entry!.description.length).toBeGreaterThan(0);
  });

  it("defines exactly the three planned sections with descriptions", () => {
    expect(WRITING_SECTIONS.map((section) => section.id)).toEqual([
      "story",
      "dictation",
      "qa",
    ]);
    for (const section of WRITING_SECTIONS) {
      expect(section.name.length).toBeGreaterThan(0);
      expect(section.description.length).toBeGreaterThan(0);
      expect(section.plannedActivity.length).toBeGreaterThan(0);
    }
    expect(new Set(WRITING_SECTIONS.map((s) => s.name)).size).toBe(3);
  });

  it("supports all six CEFR levels and the four session statuses", () => {
    expect([...CEFR_LEVELS]).toEqual(["A1", "A2", "B1", "B2", "C1", "C2"]);
    expect(Object.keys(SESSION_STATUS_LABELS).sort()).toEqual([
      "completed",
      "failed",
      "in_progress",
      "not_started",
    ]);
  });

  it("keeps AI and speech unavailable rather than faking them", async () => {
    expect(UNAVAILABLE_EVALUATOR.isAvailable).toBe(false);
    expect(UNAVAILABLE_SPEECH.isAvailable).toBe(false);
    await expect(UNAVAILABLE_EVALUATOR.evaluate({
      section: "story",
      cefrLevel: "A1",
      prompt: "…",
      submission: "…",
    })).rejects.toBeInstanceOf(CapabilityUnavailableError);
    await expect(
      UNAVAILABLE_SPEECH.transcribe({ cefrLevel: "A1", prompt: "…" }),
    ).rejects.toBeInstanceOf(CapabilityUnavailableError);
  });
});

describe("learning sessions", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });
  afterEach(() => testDb.cleanup());

  it("starts empty for a new user", () => {
    expect(listSessions()).toHaveLength(0);
    expect(getSectionStats()).toHaveLength(0);
    expect(getSessionDetail("missing")).toBeNull();
  });

  it("creates an in-progress session with the chosen level", () => {
    const session = createSession({ section: "dictation", cefrLevel: "B1" });
    expect(session.section).toBe("dictation");
    expect(session.cefrLevel).toBe("B1");
    expect(session.status).toBe("in_progress");
    expect(session.score).toBeNull();
    expect(session.itemCount).toBe(0);
    expect(session.completedAt).toBeNull();

    expect(listSessions({ section: "dictation" })).toHaveLength(1);
    expect(listSessions({ section: "story" })).toHaveLength(0);
    expect(listSessions({ cefrLevel: "A1" })).toHaveLength(0);
  });

  it("rejects an unknown section or an invalid CEFR level", () => {
    expect(() => createSession({ section: "nope", cefrLevel: "A1" })).toThrow(
      ValidationError,
    );
    expect(() => createSession({ section: "story", cefrLevel: "Z9" })).toThrow(
      ValidationError,
    );
  });

  it("finishes a session, records duration and writes dashboard activity", () => {
    const created = createSession({ section: "story", cefrLevel: "A1" });
    const finished = finishSession(created.id, "completed");

    expect(finished.status).toBe("completed");
    expect(finished.completedAt).not.toBeNull();
    expect(finished.durationSeconds).toBeGreaterThanOrEqual(0);

    const activities = getDb().select().from(learningActivity).all();
    expect(activities).toHaveLength(1);
    expect(activities[0].module).toBe("writing-listening");
    expect(activities[0].activityType).toBe("session");
    expect(activities[0].title).toContain("Story Writing");

    const progress = getDb().select().from(learningProgress).all();
    expect(progress.some((row) => row.status === "completed")).toBe(true);
  });

  it("does not write dashboard activity for an abandoned session", () => {
    const created = createSession({ section: "qa", cefrLevel: "A2" });
    finishSession(created.id, "failed");

    expect(getDb().select().from(learningActivity).all()).toHaveLength(0);
    const progress = getDb().select().from(learningProgress).all();
    expect(progress.some((row) => row.status === "completed")).toBe(false);
  });

  it("is idempotent when a session is finished twice", () => {
    const created = createSession({ section: "story", cefrLevel: "A1" });
    const first = finishSession(created.id, "completed");
    const second = finishSession(created.id, "completed");

    expect(second.status).toBe("completed");
    expect(second.completedAt).toBe(first.completedAt);
    expect(getDb().select().from(learningActivity).all()).toHaveLength(1);
  });

  it("restores an unfinished session for resuming", () => {
    const created = createSession({ section: "dictation", cefrLevel: "A1" });

    const detail = getSessionDetail(created.id)!;
    expect(detail.session.status).toBe("in_progress");
    expect(detail.submissions).toHaveLength(0);

    // The workspace resumes the latest unfinished session of the same type.
    const resumed = listSessions({ section: "dictation", status: "in_progress" });
    expect(resumed.map((item) => item.id)).toContain(created.id);
  });

  it("records submissions without inventing an evaluation or score", () => {
    const session = createSession({ section: "qa", cefrLevel: "A1" });
    const submission = recordSubmission({
      sessionId: session.id,
      position: 0,
      prompt: "Was machst du am Wochenende?",
      submission: "Ich gehe schwimmen.",
    });

    expect(submission.evaluation).toBe("not_evaluated");
    expect(submission.score).toBeNull();
    expect(submission.submission).toBe("Ich gehe schwimmen.");

    const detail = getSessionDetail(session.id)!;
    expect(detail.submissions).toHaveLength(1);
    expect(detail.session.completedCount).toBe(1);
    expect(detail.session.score).toBeNull();
  });

  it("rejects an unknown session or an empty submission", () => {
    expect(() =>
      recordSubmission({ sessionId: "missing", position: 0, submission: "x" }),
    ).toThrow();
    expect(() =>
      recordSubmission({ sessionId: "missing", position: 0, submission: "" }),
    ).toThrow(ValidationError);
  });

  it("computes per-section statistics from real rows", () => {
    const a = createSession({ section: "story", cefrLevel: "A1" });
    finishSession(a.id, "completed");
    createSession({ section: "story", cefrLevel: "A2" });
    createSession({ section: "dictation", cefrLevel: "A1" });

    const stats = getSectionStats();
    const story = stats.find((item) => item.section === "story")!;
    expect(story.sessions).toBe(2);
    expect(story.completed).toBe(1);
    expect(story.inProgress).toBe(1);
    expect(story.totalMinutes).toBeGreaterThanOrEqual(0);
    expect(story.lastStartedAt).not.toBeNull();

    expect(getSectionStats("dictation")).toHaveLength(1);
    expect(getSectionStats("story")).toHaveLength(1);
  });

  it("persists sessions across a restart", () => {
    const session = createSession({ section: "story", cefrLevel: "B2" });
    recordSubmission({
      sessionId: session.id,
      position: 0,
      submission: "Ein Satz.",
    });
    finishSession(session.id, "completed");

    const before = getSessionDetail(session.id)!;
    reopenDatabase(testDb.filePath);
    const after = getSessionDetail(session.id)!;

    expect(after.session.status).toBe("completed");
    expect(after.session.completedAt).toBe(before.session.completedAt);
    expect(after.submissions).toHaveLength(1);
    expect(after.submissions[0].submission).toBe("Ein Satz.");
    expect(listSessions()).toHaveLength(1);
  });

  it("applies every migration and keeps existing data", () => {
    expect(getSchemaVersion()).toBe(migrations.length);
    expect(migrations.length).toBeGreaterThanOrEqual(12);

    createSession({ section: "story", cefrLevel: "A1" });
    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    expect(getDb().select().from(learningSessions).all()).toHaveLength(1);
  });

  it("creates the session tables and indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    expect(tables.map((row) => row.name)).toEqual(
      expect.arrayContaining(["learning_sessions", "session_submissions"]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const names = indexes.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "idx_learning_sessions_section",
        "idx_learning_sessions_status",
        "idx_session_submissions_session",
      ]),
    );

    const columns = getDb().all(
      sql`PRAGMA table_info(learning_sessions)`,
    ) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining([
        "section",
        "cefr_level",
        "status",
        "started_at",
        "completed_at",
        "score",
        "feedback_json",
      ]),
    );
  });

  it("cascades submissions when a session is removed", () => {
    const session = createSession({ section: "story", cefrLevel: "A1" });
    recordSubmission({ sessionId: session.id, position: 0, submission: "Hallo" });
    expect(getDb().select().from(sessionSubmissions).all()).toHaveLength(1);

    getDb().delete(learningSessions).where(sql`id = ${session.id}`).run();
    expect(getDb().select().from(sessionSubmissions).all()).toHaveLength(0);
  });
});
