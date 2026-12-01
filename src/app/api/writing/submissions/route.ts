import type { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { writingExercises, writingSubmissions } from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db";
import { requireString } from "@/data/repositories/shared";
import { progressRepo } from "@/data/repositories/progressRepo";
import { activityRepo } from "@/data/repositories/activityRepo";
import {
  evaluateWriting,
  type WritingEvaluation,
  type WritingExerciseSpec,
} from "@/services/ai/writingEvaluation";
import { AiResponseError, AiUnavailableError, describeAiStatus } from "@/services/ai/provider";

export const dynamic = "force-dynamic";

const MAX_WORDS = 2000;

const parseJson = <T>(raw: string | null, fallback: T): T => {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
};

function toView(row: typeof writingSubmissions.$inferSelect) {
  return {
    id: row.id,
    exerciseId: row.exerciseId,
    originalText: row.originalText,
    wordCount: row.wordCount,
    charCount: row.charCount,
    status: row.status,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    evaluatedAt: row.evaluatedAt ? row.evaluatedAt.toISOString() : null,
    provider: row.provider,
    model: row.model,
    overallScore: row.overallScore,
    categories: parseJson(row.categoriesJson, []),
    summary: parseJson(row.summaryJson, {
      strengths: [],
      weaknesses: [],
      recommendations: [],
      grammarLessons: [],
      vocabulary: [],
      summary: "",
    }),
    corrections: parseJson(row.correctionsJson, []),
    correctedText: row.correctedText,
    error: row.error,
  };
}

function specOf(row: typeof writingExercises.$inferSelect): WritingExerciseSpec {
  const parse = (raw: string | null): string[] => {
    if (!raw) return [];
    try {
      const value: unknown = JSON.parse(raw);
      return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
    } catch {
      return [];
    }
  };

  return {
    cefrLevel: row.cefrLevel,
    topic: row.topic,
    taskType: row.taskType,
    grammarFocus: parse(row.grammarFocus),
    targetVocabulary: parse(row.targetVocabulary),
    minWords: row.minWords,
    maxWords: row.maxWords,
    instructions: row.instructions,
  };
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** GET /api/writing/submissions?id=… | ?exerciseId=… */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get("id");
  const exerciseId = params.get("exerciseId");

  try {
    if (id) {
      const rows = getDb()
        .select()
        .from(writingSubmissions)
        .where(eq(writingSubmissions.id, id))
        .limit(1)
        .all();
      if (rows.length === 0) {
        return Response.json({ error: "Submission not found" }, { status: 404 });
      }
      return Response.json({ submission: toView(rows[0]) });
    }

    const rows = getDb()
      .select()
      .from(writingSubmissions)
      .where(exerciseId ? eq(writingSubmissions.exerciseId, exerciseId) : undefined)
      .orderBy(desc(writingSubmissions.createdAt))
      .limit(50)
      .all();

    return Response.json({
      submissions: rows.map(toView),
      ai: describeAiStatus(),
    });
  } catch (error) {
    console.error("[writing/submissions] list failed:", error);
    return Response.json({ error: "Submissions are unavailable" }, { status: 500 });
  }
}

/**
 * POST /api/writing/submissions
 * Body: { action: "draft" | "evaluate", exerciseId, text }
 *
 * `draft` autosaves without calling the provider. `evaluate` stores the text
 * first, then calls the AI provider; a failure marks the row `failed` while
 * **keeping the submitted text**.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = body.action === "evaluate" ? "evaluate" : "draft";
  const exerciseId = requireStringSafe(body.exerciseId);
  const text = typeof body.text === "string" ? body.text : "";
  if (!exerciseId) {
    return Response.json({ error: "exerciseId is required" }, { status: 400 });
  }
  if (!text.trim()) {
    return Response.json({ error: "text is required" }, { status: 400 });
  }
  if (countWords(text) > MAX_WORDS) {
    return Response.json(
      { error: `The text is limited to ${MAX_WORDS} words` },
      { status: 400 },
    );
  }

  try {
    const exerciseRows = getDb()
      .select()
      .from(writingExercises)
      .where(eq(writingExercises.id, exerciseId))
      .limit(1)
      .all();
    if (exerciseRows.length === 0) {
      return Response.json({ error: "Exercise not found" }, { status: 404 });
    }
    const exercise = exerciseRows[0];

    const existingDraft = getDb()
      .select()
      .from(writingSubmissions)
      .where(eq(writingSubmissions.exerciseId, exerciseId))
      .orderBy(desc(writingSubmissions.createdAt))
      .limit(1)
      .all();

    const now = new Date();
    const submissionId =
      action === "draft" && existingDraft.length > 0 && existingDraft[0].status === "draft"
        ? existingDraft[0].id
        : `wsub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const base = {
      exerciseId,
      originalText: text,
      wordCount: countWords(text),
      charCount: text.length,
      updatedAt: now,
    };

    let created = false;
    if (action === "draft") {
      if (existingDraft.length > 0 && existingDraft[0].status === "draft") {
        getDb()
          .update(writingSubmissions)
          .set(base)
          .where(eq(writingSubmissions.id, submissionId))
          .run();
      } else {
        getDb()
          .insert(writingSubmissions)
          .values({ id: submissionId, status: "draft", createdAt: now, ...base })
          .run();
        created = true;
      }
      const row = getDb()
        .select()
        .from(writingSubmissions)
        .where(eq(writingSubmissions.id, submissionId))
        .limit(1)
        .all()[0];
      return Response.json({ submission: toView(row) }, { status: created ? 201 : 200 });
    }

    // ---- evaluate: persist the text before any network call ----
    const inserted = getDb()
      .insert(writingSubmissions)
      .values({
        id: submissionId,
        exerciseId,
        originalText: text,
        wordCount: countWords(text),
        charCount: text.length,
        status: "submitted",
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    void inserted;

    const update = (patch: Record<string, unknown>) =>
      getDb()
        .update(writingSubmissions)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(writingSubmissions.id, submissionId))
        .run();

    try {
      const evaluation = await evaluateWriting(specOf(exercise), text);
      const summary = {
        strengths: evaluation.strengths,
        weaknesses: evaluation.weaknesses,
        recommendations: evaluation.recommendations,
        grammarLessons: evaluation.grammarLessons,
        vocabulary: evaluation.vocabulary,
        summary: evaluation.summary,
      };

      update({
        status: "evaluated",
        evaluatedAt: new Date(),
        provider: evaluation.provider,
        model: evaluation.model,
        overallScore: evaluation.overall / 100,
        categoriesJson: JSON.stringify(evaluation.categories),
        summaryJson: JSON.stringify(summary),
        lessonsJson: JSON.stringify(evaluation.grammarLessons),
        correctionsJson: JSON.stringify(evaluation.corrections),
        correctedText: evaluation.correctedText,
        error: null,
      });

      // Global progress + dashboard activity (score is a real provider score).
      await progressRepo.upsert({
        module: "writing-listening",
        activityType: "story",
        subjectId: exerciseId,
        status: "completed",
        score: evaluation.overall / 100,
        attemptCount: 1,
        completedAt: new Date(),
      });
      await activityRepo.add({
        module: "writing-listening",
        activityType: "writing",
        subjectId: submissionId,
        title: `Submitted a ${exercise.taskType} text`,
        detail: `${exercise.cefrLevel} · ${exercise.topic} · score ${evaluation.overall}/100`,
      });
    } catch (error) {
      const message =
        error instanceof AiUnavailableError || error instanceof AiResponseError
          ? error.message
          : "The evaluation could not be completed.";
      update({ status: "failed", error: message });
      return Response.json(
        { error: message, submissionId, preserved: true },
        { status: error instanceof AiUnavailableError ? 503 : 502 },
      );
    }

    const row = getDb()
      .select()
      .from(writingSubmissions)
      .where(eq(writingSubmissions.id, submissionId))
      .limit(1)
      .all()[0];
    return Response.json({ submission: toView(row), ai: describeAiStatus() });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    console.error("[writing/submissions] failed:", error);
    return Response.json({ error: "The submission could not be saved" }, { status: 500 });
  }
}

function requireStringSafe(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}
