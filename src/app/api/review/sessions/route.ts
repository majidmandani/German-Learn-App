import type { NextRequest } from "next/server";
import {
  REVIEW_SOURCES,
  createSession,
  finishSession,
  getSession,
  type ReviewSource,
} from "@/data/repositories/reviewRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/** GET /api/review/sessions?id=… — the current card and progress. */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });

  try {
    return Response.json(getSession(id));
  } catch (error) {
    return handle(error, "Session is unavailable");
  }
}

/**
 * POST /api/review/sessions — start a session.
 * Body: { source, listId?, entryId? }  Returns { session: null } when nothing
 * is eligible, so the UI can show an honest "nothing due" state.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const source = body.source as ReviewSource;
  if (!REVIEW_SOURCES.includes(source) && source !== "entry") {
    return Response.json(
      { error: `source must be one of: ${[...REVIEW_SOURCES, "entry"].join(", ")}` },
      { status: 400 },
    );
  }

  try {
    const view = await createSession({
      source,
      listId: (body.listId as string | null | undefined) ?? null,
      entryId: (body.entryId as string | null | undefined) ?? null,
    });
    if (!view) return Response.json({ session: null, reason: "nothing-due" });
    return Response.json(view, { status: 201 });
  } catch (error) {
    return handle(error, "Could not start the session");
  }
}

/** PATCH /api/review/sessions — exit a running session. Body: { id, status? } */
export async function PATCH(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (typeof body.id !== "string" || !body.id) {
    return Response.json({ error: "id is required" }, { status: 400 });
  }

  try {
    const status = body.status === "completed" ? "completed" : "exited";
    return Response.json({ session: finishSession(body.id, status) });
  } catch (error) {
    return handle(error, "Could not finish the session");
  }
}

function handle(error: unknown, fallback: string): Response {
  if (error instanceof ValidationError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof NotFoundError) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  console.error("[review/sessions] failed:", error);
  return Response.json({ error: fallback }, { status: 500 });
}
