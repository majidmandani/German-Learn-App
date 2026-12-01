import type { NextRequest } from "next/server";
import {
  SEARCH_DEFAULT_LIMIT,
  SEARCH_MAX_LIMIT,
  searchDictionary,
} from "@/dictionary/search";

export const dynamic = "force-dynamic";

/**
 * GET /api/dictionary/search?q=Haus&limit=25&offset=0
 * Returns an empty result set for an empty query rather than an error.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const query = params.get("q") ?? "";
  const limit = Number(params.get("limit") ?? SEARCH_DEFAULT_LIMIT);
  const offset = Number(params.get("offset") ?? 0);

  if (!Number.isFinite(limit) || limit < 1 || limit > SEARCH_MAX_LIMIT) {
    return Response.json(
      { error: `limit must be between 1 and ${SEARCH_MAX_LIMIT}` },
      { status: 400 },
    );
  }
  if (!Number.isFinite(offset) || offset < 0) {
    return Response.json({ error: "offset must be 0 or greater" }, { status: 400 });
  }

  try {
    return Response.json(
      searchDictionary({ query, limit: Math.trunc(limit), offset: Math.trunc(offset) }),
    );
  } catch (error) {
    console.error("[dictionary/search] failed:", error);
    return Response.json({ error: "Search is temporarily unavailable" }, { status: 500 });
  }
}
