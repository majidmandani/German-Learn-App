import type { NextRequest } from "next/server";
import { submitPatternPractice } from "@/data/repositories/patternRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/patterns/practice
 * Body: { patternId, exerciseId, answer }
 *
 * Evaluates against the source-derived answer key, appends the attempt to the
 * shared exercise log and recomputes the pattern's mastery transactionally.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  for (const key of ["patternId", "exerciseId"] as const) {
    if (typeof body[key] !== "string" || !body[key]) {
      return Response.json({ error: `${key} is required` }, { status: 400 });
    }
  }
  if (typeof body.answer !== "string") {
    return Response.json({ error: "answer is required" }, { status: 400 });
  }

  try {
    const result = submitPatternPractice({
      patternId: body.patternId as string,
      exerciseId: body.exerciseId as string,
      answer: body.answer as string,
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[patterns/practice] failed:", error);
    return Response.json({ error: "Your answer could not be saved" }, { status: 500 });
  }
}
