import type { NextRequest } from "next/server";
import { vocabularyListsRepo } from "@/data/repositories/vocabularyListsRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/**
 * POST /api/vocabulary/lists/items — add a saved word to a list.
 * Body: { listId, entryId?, german, article?, wordType?, plural?, ipa? }
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (typeof body.listId !== "string" || !body.listId) {
    return Response.json({ error: "listId is required" }, { status: 400 });
  }
  if (typeof body.german !== "string" || !body.german.trim()) {
    return Response.json({ error: "german is required" }, { status: 400 });
  }

  try {
    const result = await vocabularyListsRepo.addWord({
      listId: body.listId,
      entryId: (body.entryId as string | null | undefined) ?? null,
      german: body.german as string,
      article: (body.article as string | null | undefined) ?? null,
      wordType: (body.wordType as string | null | undefined) ?? null,
      plural: (body.plural as string | null | undefined) ?? null,
      ipa: (body.ipa as string | null | undefined) ?? null,
    });
    return Response.json(result, { status: result.added ? 201 : 200 });
  } catch (error) {
    return handle(error, "Could not add the word to the list");
  }
}

/** DELETE /api/vocabulary/lists/items?listId=…&vocabularyId=… */
export async function DELETE(request: NextRequest) {
  const listId = request.nextUrl.searchParams.get("listId") ?? "";
  const vocabularyId = request.nextUrl.searchParams.get("vocabularyId") ?? "";
  if (!listId || !vocabularyId) {
    return Response.json({ error: "listId and vocabularyId are required" }, { status: 400 });
  }

  try {
    const removed = await vocabularyListsRepo.removeWord(listId, vocabularyId);
    return Response.json({ removed });
  } catch (error) {
    return handle(error, "Could not remove the word from the list");
  }
}

function handle(error: unknown, fallback: string): Response {
  if (error instanceof ValidationError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof NotFoundError) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  console.error("[vocabulary/lists/items] failed:", error);
  return Response.json({ error: fallback }, { status: 500 });
}
