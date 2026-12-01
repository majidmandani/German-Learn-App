import type { NextRequest } from "next/server";
import {
  createSession,
  finishSession,
  getSessionDetail,
  getSectionStats,
  listSessions,
  recordSubmission,
} from "@/data/repositories/learningSessionRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/**
 * GET  /api/writing?section=story&level=A1        → sessions + section stats
 * GET  /api/writing?id=…                           → one session with submissions
 * POST { action:"create", section, cefrLevel }     → opens a session
 * POST { action:"finish", id, status? }            → completes/fails a session
 * POST { action:"submit", … }                      → records one submission
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get("id");

  try {
    if (id) {
      const detail = getSessionDetail(id);
      if (!detail) return Response.json({ error: "Session not found" }, { status: 404 });
      return Response.json(detail);
    }

    const section = params.get("section")?.trim() || undefined;
    const cefrLevel = params.get("level")?.trim() || undefined;

    if (cefrLevel && !/^[A-C][12]$/.test(cefrLevel)) {
      return Response.json(
        { error: "level must be one of A1, A2, B1, B2, C1, C2" },
        { status: 400 },
      );
    }

    return Response.json({
      sessions: listSessions({ section, cefrLevel, limit: 25 }),
      stats: getSectionStats(section),
    });
  } catch (error) {
    console.error("[writing] list failed:", error);
    return Response.json({ error: "Sessions are unavailable" }, { status: 500 });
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
    if (action === "create") {
      const session = createSession({
        section: String(body.section ?? ""),
        cefrLevel: String(body.cefrLevel ?? ""),
      });
      return Response.json({ session }, { status: 201 });
    }

    if (action === "finish") {
      if (typeof body.id !== "string" || !body.id) {
        return Response.json({ error: "id is required" }, { status: 400 });
      }
      const status = body.status === "failed" ? "failed" : "completed";
      return Response.json({ session: finishSession(body.id, status) });
    }

    if (action === "submit") {
      if (typeof body.sessionId !== "string" || !body.sessionId) {
        return Response.json({ error: "sessionId is required" }, { status: 400 });
      }
      if (typeof body.submission !== "string") {
        return Response.json({ error: "submission is required" }, { status: 400 });
      }
      const result = recordSubmission({
        sessionId: body.sessionId,
        position: typeof body.position === "number" ? body.position : 0,
        prompt: (body.prompt as string | null | undefined) ?? null,
        submission: body.submission,
        expected: (body.expected as string | null | undefined) ?? null,
        evaluation: typeof body.evaluation === "string" ? body.evaluation : undefined,
        score: typeof body.score === "number" ? body.score : null,
        hintsUsed: typeof body.hintsUsed === "number" ? body.hintsUsed : 0,
        durationMs: typeof body.durationMs === "number" ? body.durationMs : null,
      });
      return Response.json({ submission: result }, { status: 201 });
    }

    return Response.json({ error: `unknown action: ${String(action)}` }, { status: 400 });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[writing] action failed:", error);
    return Response.json({ error: "The session could not be saved" }, { status: 500 });
  }
}
