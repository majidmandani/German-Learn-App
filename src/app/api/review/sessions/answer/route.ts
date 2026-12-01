import type { NextRequest } from "next/server";
import { answerSession } from "@/data/repositories/reviewRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/review/sessions/answer
 * Body: { sessionId, cardId, rating (1..4), durationMs? }
 *
 * The repository rejects a second submission for the same card (the session
 * queue pointer has already moved on), so a double click cannot double-count.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.sessionId !== "string" || !body.sessionId) {
    return Response.json({ error: "sessionId is required" }, { status: 400 });
  }
  if (typeof body.cardId !== "string" || !body.cardId) {
    return Response.json({ error: "cardId is required" }, { status: 400 });
  }
  if (typeof body.rating !== "number") {
    return Response.json({ error: "rating is required" }, { status: 400 });
  }

  try {
    const result = answerSession({
      sessionId: body.sessionId,
      cardId: body.cardId,
      rating: body.rating,
      durationMs:
        typeof body.durationMs === "number" && Number.isFinite(body.durationMs)
          ? Math.round(body.durationMs)
          : null,
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof ValidationError) {
      // 409 for the double-submit guard, 400 for a bad rating.
      const conflict = error.message.includes("already answered");
      return Response.json(
        { error: error.message },
        { status: conflict ? 409 : 400 },
      );
    }
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    console.error("[review/answer] failed:", error);
    return Response.json({ error: "The review could not be saved" }, { status: 500 });
  }
}
