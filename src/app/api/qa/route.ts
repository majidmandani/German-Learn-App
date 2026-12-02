import type { NextRequest } from "next/server";
import {
  finishSession,
  getQaStats,
  getSession,
  listSessions,
  pickQuestion,
  questionSpecFor,
  recordEvaluation,
  startSession,
  submitAnswer,
} from "@/data/repositories/qaRepo";
import { NotFoundError, ValidationError } from "@/db";
import {
  evaluateAnswer,
  parseQaEvaluation,
  QA_CATEGORIES,
} from "@/services/ai/qaEvaluation";
import {
  AiResponseError,
  AiUnavailableError,
  describeAiStatus,
} from "@/services/ai/provider";

export const dynamic = "force-dynamic";

/**
 * GET  /api/qa                        → stats + session history + ai status
 * GET  /api/qa?preview=1&level=A1      → a sample question (no session)
 * POST { action:"start", cefrLevel, topicSlug? }
 * POST { action:"answer", sessionId, answer }
 * POST { action:"finish", sessionId }
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;

  try {
    if (params.get("preview")) {
      const question = pickQuestion(params.get("level") ?? "A1", 0);
      if (!question) {
        return Response.json({ question: null, reason: "no-questions" }, { status: 200 });
      }
      return Response.json({ question, ai: describeAiStatus() });
    }

    return Response.json({
      stats: getQaStats(),
      sessions: listSessions(10),
      ai: describeAiStatus(),
      categories: QA_CATEGORIES,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[qa] list failed:", error);
    return Response.json({ error: "Question data is unavailable" }, { status: 500 });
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
    if (action === "start") {
      const view = startSession({
        cefrLevel: String(body.cefrLevel ?? "A1"),
        topicSlug: (body.topicSlug as string | null | undefined) ?? null,
      });
      if (!view) {
        return Response.json(
          { session: null, reason: "no-questions" },
          { status: 200 },
        );
      }
      return Response.json(view, { status: 201 });
    }

    if (action === "finish") {
      if (typeof body.sessionId !== "string" || !body.sessionId) {
        return Response.json({ error: "sessionId is required" }, { status: 400 });
      }
      return Response.json({ session: finishSession(body.sessionId) });
    }

    if (action === "answer") {
      if (typeof body.sessionId !== "string" || !body.sessionId) {
        return Response.json({ error: "sessionId is required" }, { status: 400 });
      }
      if (typeof body.answer !== "string") {
        return Response.json({ error: "answer is required" }, { status: 400 });
      }

      const stored = submitAnswer({
        sessionId: body.sessionId,
        answer: body.answer,
      });

      const spec = questionSpecFor(stored.question);

      // Evaluation is attempted after the answer is safely stored, so a
      // provider failure never loses the learner's text.
      try {
        const evaluation = await evaluateAnswer(spec, body.answer);
        await recordEvaluation({
          attemptId: stored.attemptId,
          status: "evaluated",
          score: evaluation.overall,
          evaluation,
          grammar: evaluation.grammarLessons,
          lessons: evaluation.vocabulary,
        });
        return Response.json({
          ...stored,
          evaluation,
          ai: describeAiStatus(),
        });
      } catch (error) {
        const message =
          error instanceof AiUnavailableError || error instanceof AiResponseError
            ? error.message
            : "The answer could not be evaluated.";
        await recordEvaluation({
          attemptId: stored.attemptId,
          status: "failed",
          error: message,
        });
        return Response.json(
          {
            ...stored,
            evaluation: null,
            error: message,
            ai: describeAiStatus(),
          },
          { status: error instanceof AiUnavailableError ? 503 : 502 },
        );
      }
    }

    return Response.json({ error: `unknown action: ${String(action)}` }, { status: 400 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[qa] action failed:", error);
    return Response.json({ error: "The request could not be completed" }, { status: 500 });
  }
}
