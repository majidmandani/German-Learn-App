import type { NextRequest } from "next/server";
import {
  listCategories,
  listLevels,
  listTopics,
} from "@/data/repositories/grammarRepo";

export const dynamic = "force-dynamic";

/**
 * GET /api/grammar?level=A1&category=…&q=…&limit=200
 *
 * Returns the CEFR levels (with real topic/completion counts), the categories
 * of the selected level, and the matching topic list.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const level = params.get("level")?.trim() || undefined;
  const category = params.get("category")?.trim() || undefined;
  const search = params.get("q")?.trim() || undefined;
  const limit = Number(params.get("limit") ?? 200);

  if (level && !/^[A-C][12]$/.test(level)) {
    return Response.json({ error: "level must be one of A1, A2, B1, B2, C1, C2" }, { status: 400 });
  }
  if (!Number.isFinite(limit) || limit < 1 || limit > 500) {
    return Response.json({ error: "limit must be between 1 and 500" }, { status: 400 });
  }

  try {
    const levels = listLevels();
    const categories = listCategories(level);
    const topics = listTopics({
      levelCode: level,
      categoryId: category,
      search,
      limit: Math.trunc(limit),
    });

    return Response.json({
      levels,
      categories,
      topics,
      search: search ?? null,
      activeLevel: level ?? null,
      activeCategory: category ?? null,
    });
  } catch (error) {
    console.error("[grammar] list failed:", error);
    return Response.json({ error: "Grammar content is unavailable" }, { status: 500 });
  }
}
