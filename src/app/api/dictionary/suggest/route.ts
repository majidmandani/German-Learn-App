import type { NextRequest } from "next/server";
import { SUGGEST_DEFAULT_LIMIT, suggestDictionary } from "@/dictionary/search";

export const dynamic = "force-dynamic";

/** GET /api/dictionary/suggest?q=Häu — lightweight autocomplete. */
export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const limit = Number(request.nextUrl.searchParams.get("limit") ?? SUGGEST_DEFAULT_LIMIT);

  if (!Number.isFinite(limit) || limit < 1 || limit > 20) {
    return Response.json({ error: "limit must be between 1 and 20" }, { status: 400 });
  }

  try {
    return Response.json({ suggestions: suggestDictionary(query, Math.trunc(limit)) });
  } catch (error) {
    console.error("[dictionary/suggest] failed:", error);
    return Response.json({ suggestions: [] }, { status: 200 });
  }
}
