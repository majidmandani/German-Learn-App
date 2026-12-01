import type { NextRequest } from "next/server";
import { vocabularyListsRepo } from "@/data/repositories/vocabularyListsRepo";
import { NotFoundError, ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/** GET /api/vocabulary/lists — all lists with word counts. */
export async function GET() {
  try {
    return Response.json({ lists: await vocabularyListsRepo.list() });
  } catch (error) {
    console.error("[vocabulary/lists] list failed:", error);
    return Response.json({ error: "Lists are temporarily unavailable" }, { status: 500 });
  }
}

/** POST /api/vocabulary/lists — create a list. */
export async function POST(request: NextRequest) {
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Invalid JSON body" }, { status: 400 });

  try {
    const list = await vocabularyListsRepo.create({
      name: body.name as string,
      description: (body.description as string | null | undefined) ?? null,
    });
    return Response.json({ list }, { status: 201 });
  } catch (error) {
    return handle(error, "Could not create the list");
  }
}

/** PATCH /api/vocabulary/lists — rename or edit a list. */
export async function PATCH(request: NextRequest) {
  const body = await readJson(request);
  if (!body) return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  if (typeof body.id !== "string" || !body.id) {
    return Response.json({ error: "id is required" }, { status: 400 });
  }

  try {
    const list = await vocabularyListsRepo.rename(body.id, {
      name: body.name as string | undefined,
      description: body.description as string | null | undefined,
    });
    return Response.json({ list });
  } catch (error) {
    return handle(error, "Could not update the list");
  }
}

/** DELETE /api/vocabulary/lists?id=… — deletes the list only. */
export async function DELETE(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });

  try {
    const removed = await vocabularyListsRepo.remove(id);
    if (!removed) return Response.json({ error: "List not found" }, { status: 404 });
    return Response.json({ removed: true });
  } catch (error) {
    return handle(error, "Could not delete the list");
  }
}

async function readJson(request: NextRequest): Promise<Record<string, unknown> | null> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function handle(error: unknown, fallback: string): Response {
  if (error instanceof ValidationError) {
    return Response.json({ error: error.message }, { status: 400 });
  }
  if (error instanceof NotFoundError) {
    return Response.json({ error: error.message }, { status: 404 });
  }
  console.error("[vocabulary/lists] failed:", error);
  return Response.json({ error: fallback }, { status: 500 });
}
