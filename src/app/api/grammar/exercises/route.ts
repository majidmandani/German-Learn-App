import type { NextRequest } from "next/server";
import {
  getGrammarStats,
  getMastery,
  listExercises,
  submitAnswer,
} from "@/data/repositories/grammarExerciseRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/grammar/exercises?topic=slug
 * GET /api/grammar/exercises            → module statistics only
 */
export async function GET(request: NextRequest) {
  const topic = request.nextUrl.searchParams.get("topic");

  try {
    if (!topic) return Response.json({ stats: getGrammarStats() });

    const exercises = listExercises(topic);
    return Response.json({
      exercises,
      mastery: getMastery(topic),
      stats: getGrammarStats(),
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[grammar/exercises] list failed:", error);
    return Response.json({ error: "Exercises are unavailable" }, { status: 500 });
  }
}

/**
 * POST /api/grammar/exercises
 * Body: { exerciseId, answer, hintsUsed?, selfAssessment? }
 *
 * An open-ended answer that cannot be judged returns
 * `needsSelfAssessment: true` **without recording anything**; the follow-up
 * call carries the learner's own decision.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.exerciseId !== "string" || !body.exerciseId) {
    return Response.json({ error: "exerciseId is required" }, { status: 400 });
  }
  if (typeof body.answer !== "string") {
    return Response.json({ error: "answer is required" }, { status: 400 });
  }
  if (
    body.selfAssessment !== undefined &&
    typeof body.selfAssessment !== "boolean"
  ) {
    return Response.json({ error: "selfAssessment must be a boolean" }, { status: 400 });
  }

  try {
    const outcome = submitAnswer({
      exerciseId: body.exerciseId,
      answer: body.answer,
      hintsUsed: typeof body.hintsUsed === "number" ? body.hintsUsed : 0,
      durationMs: typeof body.durationMs === "number" ? body.durationMs : null,
      selfAssessment: body.selfAssessment as boolean | undefined,
    });

    if (outcome.needsSelfAssessment) {
      // The correct answer travels back so the learner can compare — nothing
      // is recorded until they decide.
      const exercises = listExercises(outcome.mastery.topicId);
      const exercise = exercises.find((item) => item.id === body.exerciseId);
      return Response.json({
        needsSelfAssessment: true,
        correctAnswer: exercise ? exercise.options?.[0] ?? null : null,
        sourcePrompt: exercise?.context ?? null,
        mastery: outcome.mastery,
      });
    }

    return Response.json(outcome);
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[grammar/exercises] submit failed:", error);
    return Response.json({ error: "The answer could not be saved" }, { status: 500 });
  }
}
