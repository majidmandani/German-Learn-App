import type { NextRequest } from "next/server";
import {
  queryVocabulary,
  vocabularyRepo,
  type VocabularyQuery,
} from "@/data/repositories/vocabularyRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

const STATUSES = ["new", "learning", "difficult", "mastered"];

/**
 * PATCH /api/vocabulary — update a saved word (favourite, status, notes).
 * Body: { id, favorite?, learningStatus?, notes? }
 */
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
  if (
    body.learningStatus !== undefined &&
    !STATUSES.includes(body.learningStatus as string)
  ) {
    return Response.json(
      { error: `learningStatus must be one of: ${STATUSES.join(", ")}` },
      { status: 400 },
    );
  }
  if (body.notes !== undefined && body.notes !== null && typeof body.notes !== "string") {
    return Response.json({ error: "notes must be a string" }, { status: 400 });
  }

  try {
    const current = await vocabularyRepo.findById(body.id);
    if (!current) throw new NotFoundError("vocabulary", body.id);

    const patch: {
      favorite?: boolean;
      learningStatus?: string;
      notes?: string | null;
    } = {};
    if (body.favorite !== undefined) {
      if (typeof body.favorite !== "boolean") {
        throw new ValidationError("favorite must be a boolean");
      }
      patch.favorite = body.favorite;
    }
    if (typeof body.learningStatus === "string") patch.learningStatus = body.learningStatus;
    if (body.notes === null) patch.notes = null;
    else if (typeof body.notes === "string") patch.notes = body.notes;

    const updated = await vocabularyRepo.update(body.id, patch);
    return Response.json({ word: updated });
  } catch (error) {
    if (error instanceof NotFoundError) {
      return Response.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[vocabulary] update failed:", error);
    return Response.json({ error: "Update failed" }, { status: 500 });
  }
}

/**
 * GET /api/vocabulary?scope=all|favorites|difficult|mastered|list
 *                 &listId=…&search=…&sort=recent|alphabetical|oldest|status
 *                 &limit=50&offset=0
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const scope = params.get("scope") ?? "all";
  const sort = params.get("sort") ?? "recent";
  const limit = Number(params.get("limit") ?? 50);
  const offset = Number(params.get("offset") ?? 0);

  if (!["all", "favorites", "difficult", "mastered", "list"].includes(scope)) {
    return Response.json({ error: "unknown scope" }, { status: 400 });
  }
  if (!["recent", "alphabetical", "oldest", "status"].includes(sort)) {
    return Response.json({ error: "unknown sort" }, { status: 400 });
  }
  if (!Number.isFinite(limit) || limit < 1 || limit > 200) {
    return Response.json({ error: "limit must be between 1 and 200" }, { status: 400 });
  }
  if (!Number.isFinite(offset) || offset < 0) {
    return Response.json({ error: "offset must be 0 or greater" }, { status: 400 });
  }

  const query: VocabularyQuery = {
    scope: scope as VocabularyQuery["scope"],
    listId: params.get("listId") ?? undefined,
    search: params.get("search") ?? undefined,
    sort: sort as VocabularyQuery["sort"],
    limit: Math.trunc(limit),
    offset: Math.trunc(offset),
  };

  try {
    const { items, total } = await queryVocabulary(query);
    return Response.json({ items, total, limit: query.limit, offset: query.offset });
  } catch (error) {
    console.error("[vocabulary] query failed:", error);
    const message =
      error instanceof Error && error.message.includes("listId")
        ? "listId is required for the list scope"
        : "Vocabulary is temporarily unavailable";
    return Response.json({ error: message }, { status: 400 });
  }
}
