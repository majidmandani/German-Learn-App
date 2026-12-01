import type { NextRequest } from "next/server";
import { getPatternDetail, getPatternStats, listPatternCategories, listPatterns } from "@/data/repositories/patternRepo";
import { searchPatterns } from "@/patterns/import";

export const dynamic = "force-dynamic";

/**
 * GET /api/patterns                      → categories + patterns + stats
 * GET /api/patterns?id=…                 → one pattern detail (incl. exercises)
 * GET /api/patterns?q=…&category=…&cefr=… → keyword search / filtered list
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get("id");

  try {
    if (id) {
      const detail = getPatternDetail(id);
      if (!detail) return Response.json({ error: "Pattern not found" }, { status: 404 });
      return Response.json({ detail });
    }

    const keyword = params.get("q")?.trim();
    const category = params.get("category")?.trim() || undefined;
    const cefr = params.get("cefr")?.trim() || undefined;

    if (cefr && !/^[A-C][12]$/.test(cefr)) {
      return Response.json(
        { error: "cefr must be one of A1, A2, B1, B2, C1, C2" },
        { status: 400 },
      );
    }

    const categories = listPatternCategories();

    if (keyword) {
      const results = searchPatterns({ keyword, category, cefr, limit: 200 });
      const byId = new Map(listPatterns({ category, cefr }).map((item) => [item.id, item]));
      return Response.json({
        categories,
        patterns: results
          .map((result) => {
            const item = byId.get(result.id);
            return item
              ? { ...item, matchedTitle: result.title }
              : {
                  id: result.id,
                  title: result.title,
                  germanTemplate: result.germanTemplate,
                  englishExplanation: result.englishExplanation,
                  cefrLevel: result.cefrLevel,
                  categorySlug: result.categorySlug,
                  categoryName: result.categoryName,
                  register: result.register,
                  exampleCount: result.exampleCount,
                  status: "not_started" as const,
                  accuracy: 0,
                };
          })
          .filter((item) => !category || item.categorySlug === category),
        stats: getPatternStats(),
        search: keyword,
      });
    }

    return Response.json({
      categories,
      patterns: listPatterns({ category, cefr }),
      stats: getPatternStats(),
      search: null,
    });
  } catch (error) {
    console.error("[patterns] list failed:", error);
    return Response.json({ error: "Sentence patterns are unavailable" }, { status: 500 });
  }
}
