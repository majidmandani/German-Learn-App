import type { NextRequest } from "next/server";
import { getDictionaryEntry, patchDictionaryEntry } from "@/dictionary/entry";
import { ValidationError } from "@/db";

export const dynamic = "force-dynamic";

/** GET /api/dictionary/entry?id=… — full detail view payload. */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id") ?? "";
  if (!id) return Response.json({ error: "id is required" }, { status: 400 });

  try {
    const entry = getDictionaryEntry(id);
    if (!entry) {
      return Response.json({ error: "Entry not found" }, { status: 404 });
    }
    return Response.json({ entry });
  } catch (error) {
    console.error("[dictionary/entry] load failed:", error);
    return Response.json({ error: "Entry is temporarily unavailable" }, { status: 500 });
  }
}

/** PATCH /api/dictionary/entry — favourite / notes / add-to-vocabulary. */
export async function PATCH(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const payload = body as Record<string, unknown>;
  if (typeof payload.entryId !== "string" || !payload.entryId) {
    return Response.json({ error: "entryId is required" }, { status: 400 });
  }
  if (payload.notes !== undefined && payload.notes !== null && typeof payload.notes !== "string") {
    return Response.json({ error: "notes must be a string" }, { status: 400 });
  }
  if (payload.favorite !== undefined && typeof payload.favorite !== "boolean") {
    return Response.json({ error: "favorite must be a boolean" }, { status: 400 });
  }
  if (
    payload.status !== undefined &&
    !["new", "learning", "difficult", "mastered"].includes(payload.status as string)
  ) {
    return Response.json(
      { error: "status must be one of: new, learning, difficult, mastered" },
      { status: 400 },
    );
  }

  try {
    const result = patchDictionaryEntry({
      entryId: payload.entryId,
      favorite: payload.favorite as boolean | undefined,
      notes: payload.notes as string | null | undefined,
      addToVocabulary: payload.addToVocabulary as boolean | undefined,
      status: payload.status as string | undefined,
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof ValidationError) {
      const notFound = error.message.includes("not found");
      return Response.json(
        { error: notFound ? "Entry not found" : error.message },
        { status: notFound ? 404 : 400 },
      );
    }
    console.error("[dictionary/entry] update failed:", error);
    return Response.json({ error: "Update failed" }, { status: 500 });
  }
}
