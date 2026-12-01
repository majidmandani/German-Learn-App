import type { NextRequest } from "next/server";
import { getLesson, setTopicProgress } from "@/data/repositories/grammarRepo";
import { NotFoundError, ValidationError } from "@/db";
import type { GrammarProgressStatus } from "@/grammar/grammarTypes";

export const dynamic = "force-dynamic";

const STATUSES: GrammarProgressStatus[] = ["not_started", "in_progress", "completed"];

/** GET /api/grammar/topic?slug=… — the full lesson payload. */
export async function GET(request: NextRequest) {
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!slug) return Response.json({ error: "slug is required" }, { status: 400 });

  try {
    const lesson = getLesson(slug);
    if (!lesson) return Response.json({ error: "Topic not found" }, { status: 404 });
    return Response.json({ lesson });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[grammar/topic] load failed:", error);
    return Response.json({ error: "The lesson could not be loaded" }, { status: 500 });
  }
}

/** POST /api/grammar/topic — record learning progress. Body: { slug, status } */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.slug !== "string" || !body.slug) {
    return Response.json({ error: "slug is required" }, { status: 400 });
  }
  if (!STATUSES.includes(body.status as GrammarProgressStatus)) {
    return Response.json(
      { error: `status must be one of: ${STATUSES.join(", ")}` },
      { status: 400 },
    );
  }

  try {
    const status = await setTopicProgress(
      body.slug,
      body.status as GrammarProgressStatus,
    );
    return Response.json({ slug: body.slug, status });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[grammar/topic] progress failed:", error);
    return Response.json({ error: "Progress could not be saved" }, { status: 500 });
  }
}
