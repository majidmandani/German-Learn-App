import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import { qaAttempts, qaSessions } from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import { requireString } from "./shared";
import { progressRepo } from "./progressRepo";
import { activityRepo } from "./activityRepo";
import { parsePhrasebook } from "@/patterns/import";
import { WIKIVOYAGE_PHRASEBOOK } from "@/patterns/sources";
import {
  QA_TOPICS,
  answerCriteria,
  cefrForWordCount,
  isQuestion,
  pickGermanSide,
  questionType,
  routeTopic,
  wordCountOf,
} from "@/qa/questions";
import type { QaQuestionSpec } from "@/services/ai/qaEvaluation";

/**
 * Question & Answer persistence and question selection.
 *
 * Questions are **real German questions** from the cached, licence-verified
 * Wikivoyage phrasebook (CC BY-SA 4.0) already used by the sentence-pattern
 * module. The "reference" holds accepted-answer *criteria* derived from the
 * question word — never a model answer — so no answer key is fabricated and no
 * single sentence is required. Evaluation happens in the API layer; this
 * module stores answers and results, it never invents them.
 */

const MODULE = "writing-listening";
const ACTIVITY_TYPE = "qa";
export const SESSION_SIZE = 5;

/** Default source file; `PHRASEBOOK_PATH` overrides it (used by tests). */
const PHRASEBOOK_DEFAULT = path.join(
  process.cwd(),
  "data",
  "sources",
  "wikivoyage-german-phrasebook.wiki",
);

function phrasebookPath(): string {
  return process.env.PHRASEBOOK_PATH?.trim() || PHRASEBOOK_DEFAULT;
}

export interface QaQuestionView {
  /** Stable hash of the question text — identifies it across sessions. */
  id: string;
  question: string;
  topic: string;
  topicSlug: string;
  cefrLevel: string;
  difficulty: number;
  reference: string[];
  context: string | null;
  grammarTags: string[];
  /** No native audio exists in the phrasebook source — never substituted. */
  audioUrl: string | null;
  audioAttribution: string | null;
  sourceName: string | null;
  sourceLicense: string | null;
}

interface PhraseQuestion {
  question: string;
  context: string;
  register: string | null;
}

const CEFR_ORDER = ["A1", "A2", "B1", "B2", "C1", "C2"];

/** Reads the cached source file; returns nothing when it is unavailable. */
function loadQuestions(): PhraseQuestion[] {
  try {
    const file = phrasebookPath();
    if (!fs.existsSync(file)) return [];
    const wikitext = fs.readFileSync(file, "utf8");
    return parsePhrasebook(wikitext)
      .map((row) => {
        const sides = pickGermanSide(row.purpose, row.german);
        return {
          question: sides.german,
          context: sides.english,
          register: row.register,
        };
      })
      .filter((row) => isQuestion(row.question));
  } catch {
    return [];
  }
}

function toView(question: PhraseQuestion): QaQuestionView {
  const words = wordCountOf(question.question);
  const cefr = cefrForWordCount(words);
  const topic = routeTopic(question.question, [question.context]);
  const difficulty = Math.min(5, Math.max(1, CEFR_ORDER.indexOf(cefr) + 1));

  return {
    id: `q-${createHash("sha1").update(question.question).digest("hex").slice(0, 16)}`,
    question: question.question,
    topic: topic.name,
    topicSlug: topic.slug,
    cefrLevel: cefr,
    difficulty,
    reference: answerCriteria(question.question),
    context: question.context,
    grammarTags: [
      questionType(question.question),
      ...(question.register ? [question.register] : []),
    ],
    audioUrl: null,
    audioAttribution: null,
    sourceName: WIKIVOYAGE_PHRASEBOOK.name,
    sourceLicense: WIKIVOYAGE_PHRASEBOOK.license,
  };
}

/** Selects the next question: level band → topic → deterministic position. */
export function pickQuestion(
  cefrLevel: string,
  position: number,
  topicSlug?: string,
): QaQuestionView | null {
  if (!/^[A-C][12]$/.test(cefrLevel)) {
    throw new ValidationError("cefrLevel must be one of A1, A2, B1, B2, C1, C2");
  }

  const pool = loadQuestions()
    .map(toView)
    .filter((question) => (topicSlug ? question.topicSlug === topicSlug : true));

  // Fall back to the nearest available band when this level has no questions
  // (C2 in particular) — documented rather than silently mixing levels.
  let candidates = pool.filter((question) => question.cefrLevel === cefrLevel);
  if (candidates.length === 0 && pool.length > 0) {
    const wanted = cefrLevel.charCodeAt(1) - 48;
    candidates = [...pool].sort(
      (a, b) =>
        Math.abs((a.cefrLevel.charCodeAt(1) - 48) - wanted) -
        Math.abs((b.cefrLevel.charCodeAt(1) - 48) - wanted),
    );
    candidates = candidates.slice(0, Math.max(1, Math.min(20, candidates.length)));
  }
  if (candidates.length === 0) return null;

  return candidates[position % candidates.length];
}

export interface QaSessionSummary {
  id: string;
  cefrLevel: string;
  status: string;
  position: number;
  questionCount: number;
  startedAt: string;
  finishedAt: string | null;
}

function summarize(row: typeof qaSessions.$inferSelect): QaSessionSummary {
  return {
    id: row.id,
    cefrLevel: row.cefrLevel,
    status: row.status,
    position: row.position,
    questionCount: row.questionCount,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

export interface QaSessionView {
  session: QaSessionSummary;
  question: QaQuestionView | null;
  completed: boolean;
}

export function startSession(input: {
  cefrLevel: string;
  topicSlug?: string | null;
}): QaSessionView | null {
  const cefrLevel = requireString(input.cefrLevel, "cefrLevel", 4);
  const first = pickQuestion(cefrLevel, 0, input.topicSlug ?? undefined);
  if (!first) return null;

  const id = `qa-${cefrLevel}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const at = new Date();
  getDb()
    .insert(qaSessions)
    .values({
      id,
      cefrLevel,
      status: "in_progress",
      position: 0,
      questionCount: SESSION_SIZE,
      startedAt: at,
      updatedAt: at,
    })
    .run();

  return getSession(id);
}

export function getSession(id: string): QaSessionView {
  const normalized = requireString(id, "id", 64);
  const rows = getDb()
    .select()
    .from(qaSessions)
    .where(eq(qaSessions.id, normalized))
    .limit(1)
    .all();
  if (rows.length === 0) throw new NotFoundError("Q&A session", normalized);

  const row = rows[0];
  const completed = row.status !== "in_progress" || row.position >= row.questionCount;
  const question = completed
    ? null
    : pickQuestion(row.cefrLevel, row.position, undefined);

  return { session: summarize(row), question, completed };
}

export interface StoredAnswer {
  attemptId: string;
  /** The question that was just answered. */
  question: QaQuestionView;
  /** The following question, or null when the session is complete. */
  nextQuestion: QaQuestionView | null;
  session: QaSessionSummary;
  completed: boolean;
}

/**
 * Stores the learner's answer and advances the session. Evaluation happens in
 * the API layer afterwards and is written by `recordEvaluation`.
 */
export function submitAnswer(input: {
  sessionId: string;
  answer: string;
}): StoredAnswer {
  const sessionId = requireString(input.sessionId, "sessionId", 64);
  const answer = requireString(input.answer, "answer", 4000);

  return withTransaction((db) => {
    const rows = db
      .select()
      .from(qaSessions)
      .where(eq(qaSessions.id, sessionId))
      .limit(1)
      .all();
    if (rows.length === 0) throw new NotFoundError("Q&A session", sessionId);
    const session = rows[0];

    if (session.status !== "in_progress") {
      throw new ValidationError("this session has already finished");
    }
    if (session.position >= session.questionCount) {
      throw new ValidationError("no questions left in this session");
    }

    const question = pickQuestion(session.cefrLevel, session.position, undefined);
    if (!question) throw new ValidationError("no question is available for this level");

    const previous = db
      .select({ score: qaAttempts.score })
      .from(qaAttempts)
      .where(
        and(
          eq(qaAttempts.sessionId, sessionId),
          eq(qaAttempts.questionRef, question.id),
        ),
      )
      .all();
    const repeatedMistake =
      previous.length > 0 && previous.every((row) => row.score !== null && row.score < 60);

    const attemptId = `qaa-${sessionId}-${session.position}-${Date.now()}`;
    const at = new Date();
    db.insert(qaAttempts)
      .values({
        id: attemptId,
        sessionId,
        position: session.position,
        question: question.question,
        questionRef: question.id,
        topic: question.topicSlug,
        referenceJson: JSON.stringify(question.reference),
        answer,
        status: "submitted",
        cefrLevel: question.cefrLevel,
        repeatedMistake,
        createdAt: at,
      })
      .run();

    const position = session.position + 1;
    const completed = position >= session.questionCount;
    db.update(qaSessions)
      .set({
        position,
        status: completed ? "completed" : "in_progress",
        finishedAt: completed ? at : null,
        updatedAt: at,
      })
      .where(eq(qaSessions.id, sessionId))
      .run();

    const updated = db
      .select()
      .from(qaSessions)
      .where(eq(qaSessions.id, sessionId))
      .limit(1)
      .all()[0];

    const nextQuestion = completed
      ? null
      : pickQuestion(updated.cefrLevel, updated.position, undefined);

    return {
      attemptId,
      question,
      nextQuestion,
      session: summarize(updated),
      completed,
    };
  });
}

/** Writes the AI evaluation (or the failure) onto an existing attempt. */
export async function recordEvaluation(input: {
  attemptId: string;
  status: "evaluated" | "failed";
  score?: number | null;
  evaluation?: unknown;
  grammar?: unknown;
  lessons?: unknown;
  error?: string | null;
}): Promise<void> {
  const attemptId = requireString(input.attemptId, "attemptId", 80);
  const at = new Date();

  getDb()
    .update(qaAttempts)
    .set({
      status: input.status,
      score: input.score ?? null,
      evaluationJson: input.evaluation ? JSON.stringify(input.evaluation) : null,
      grammarJson: input.grammar ? JSON.stringify(input.grammar) : null,
      lessonsJson: input.lessons ? JSON.stringify(input.lessons) : null,
      error: input.error ?? null,
      evaluatedAt: at,
    })
    .where(eq(qaAttempts.id, attemptId))
    .run();

  if (input.status !== "evaluated") return;

  const attempt = getDb()
    .select()
    .from(qaAttempts)
    .where(eq(qaAttempts.id, attemptId))
    .limit(1)
    .all()[0];
  if (!attempt) return;

  const score = input.score ?? 0;
  await progressRepo.upsert({
    module: MODULE,
    activityType: ACTIVITY_TYPE,
    subjectId: attempt.sessionId,
    status: "completed",
    score: score / 100,
    attemptCount: 1,
    completedAt: at,
  });
  await activityRepo.add({
    module: MODULE,
    activityType: ACTIVITY_TYPE,
    subjectId: attempt.id,
    title: "Answered a German question",
    detail: `${attempt.cefrLevel} · score ${Math.round(score)}/100`,
    occurredAt: at,
  });
}

export function finishSession(id: string): QaSessionSummary {
  const sessionId = requireString(id, "id", 64);
  const rows = getDb()
    .select()
    .from(qaSessions)
    .where(eq(qaSessions.id, sessionId))
    .limit(1)
    .all();
  if (rows.length === 0) throw new NotFoundError("Q&A session", sessionId);

  if (rows[0].status === "in_progress") {
    const at = new Date();
    getDb()
      .update(qaSessions)
      .set({ status: "exited", finishedAt: at, updatedAt: at })
      .where(eq(qaSessions.id, sessionId))
      .run();
  }
  const updated = getDb()
    .select()
    .from(qaSessions)
    .where(eq(qaSessions.id, sessionId))
    .limit(1)
    .all()[0];
  return summarize(updated);
}

export function listSessions(limit = 10): QaSessionSummary[] {
  const capped = Math.min(Math.max(1, limit), 50);
  return getDb()
    .select()
    .from(qaSessions)
    .orderBy(desc(qaSessions.startedAt))
    .limit(capped)
    .all()
    .map(summarize);
}

export interface QaStats {
  sessions: number;
  completed: number;
  answers: number;
  evaluated: number;
  failed: number;
  averageScore: number | null;
  repeatedMistakes: number;
  topics: Array<{ topic: string; count: number }>;
}

export function getQaStats(): QaStats {
  const db = getDb();
  const sessions = db.select().from(qaSessions).all();
  const attempts = db.select().from(qaAttempts).all();

  const scores = attempts
    .filter((row) => row.status === "evaluated" && row.score !== null)
    .map((row) => row.score as number);

  const byTopic = new Map<string, number>();
  for (const attempt of attempts) {
    const key = attempt.topic ?? "everyday";
    byTopic.set(key, (byTopic.get(key) ?? 0) + 1);
  }

  return {
    sessions: sessions.length,
    completed: sessions.filter((row) => row.status === "completed").length,
    answers: attempts.length,
    evaluated: attempts.filter((row) => row.status === "evaluated").length,
    failed: attempts.filter((row) => row.status === "failed").length,
    averageScore:
      scores.length > 0 ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null,
    repeatedMistakes: attempts.filter((row) => row.repeatedMistake).length,
    topics: Array.from(byTopic.entries())
      .map(([topic, count]) => ({ topic, count }))
      .sort((a, b) => b.count - a.count),
  };
}

export function questionSpecFor(question: QaQuestionView): QaQuestionSpec {
  return {
    cefrLevel: question.cefrLevel,
    topic: question.topic,
    question: question.question,
    reference: question.reference,
    context: question.context ?? undefined,
  };
}

export { QA_TOPICS };
