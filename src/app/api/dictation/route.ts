import type { NextRequest } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { dictationAttempts } from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db";
import { requireString } from "@/data/repositories/shared";
import { progressRepo } from "@/data/repositories/progressRepo";
import { activityRepo } from "@/data/repositories/activityRepo";
import {
  MAX_PLAYS,
  pickExercise,
  registerPlay,
  submitTranscription,
} from "@/data/repositories/dictationRepo";

export const dynamic = "force-dynamic";

/**
 * GET  /api/dictation?level=A1          → next exercise (authentic recording)
 * GET  /api/dictation?history=1          → previous dictation attempts
 * POST { action:"play",  … }             → server-enforced replay counter
 * POST { action:"submit", … }            → German-aware transcription evaluation
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  try {
    if (params.get("history")) {
      const rows = getDb()
        .select()
        .from(dictationAttempts)
        .where(
          params.get("level")
            ? eq(dictationAttempts.cefrLevel, params.get("level") as string)
            : undefined,
        )
        .orderBy(desc(dictationAttempts.startedAt))
        .limit(30)
        .all();

      return Response.json({
        history: rows
          .filter((row) => row.status === "evaluated")
          .map((row) => ({
            id: row.id,
            exerciseRef: row.exerciseRef,
            cefrLevel: row.cefrLevel,
            difficulty: row.difficulty,
            accuracy: row.accuracy,
            spellingAccuracy: row.spellingAccuracy,
            playCount: row.playCount,
            submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
            submission: row.submission,
            correctedText: row.correctedText,
          })),
      });
    }

    const level = params.get("level") ?? "A1";
    const exercise = pickExercise(level);
    if (!exercise) {
      return Response.json(
        { exercise: null, reason: "no-audio-at-level" },
        { status: 200 },
      );
    }
    return Response.json({ exercise, maxPlays: MAX_PLAYS });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[dictation] list failed:", error);
    return Response.json({ error: "Exercises are unavailable" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const action = body.action;
  try {
    if (action === "play") {
      const level = requireString(body.cefrLevel, "cefrLevel", 4);
      const exerciseRef = requireString(body.exerciseRef, "exerciseRef", 160);
      const result = registerPlay(level, exerciseRef);
      return Response.json({ ...result, maxPlays: MAX_PLAYS });
    }

    if (action === "submit") {
      const level = requireString(body.cefrLevel, "cefrLevel", 4);
      const exerciseRef = requireString(body.exerciseRef, "exerciseRef", 160);
      const submission = requireString(body.submission, "submission", 5000);

      const result = submitTranscription({ cefrLevel: level, exerciseRef, submission });

      // Connect to the global progress + dashboard activity (async is safe here).
      await progressRepo.upsert({
        module: "writing-listening",
        activityType: "dictation",
        subjectId: exerciseRef,
        status: "completed",
        score: result.comparison.overall,
        attemptCount: 1,
        completedAt: new Date(),
      });
      await activityRepo.add({
        module: "writing-listening",
        activityType: "dictation",
        subjectId: exerciseRef,
        title: "Completed a dictation",
        detail: `${level} · accuracy ${Math.round(result.comparison.overall * 100)}%`,
      });

      return Response.json(result);
    }

    return Response.json({ error: `unknown action: ${String(action)}` }, { status: 400 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[dictation] action failed:", error);
    return Response.json({ error: "The request could not be completed" }, { status: 500 });
  }
}
