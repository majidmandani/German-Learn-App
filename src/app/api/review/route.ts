import {
  ensureSrsConfig,
  getReviewHistory,
  getReviewStats,
  listRecentSessions,
} from "@/data/repositories/reviewRepo";

export const dynamic = "force-dynamic";

/**
 * GET /api/review — review dashboard payload: real counts, review history and
 * the FSRS configuration actually in use.
 */
export async function GET() {
  try {
    return Response.json({
      stats: getReviewStats(),
      history: getReviewHistory(),
      recentSessions: listRecentSessions(5),
      config: ensureSrsConfig(),
    });
  } catch (error) {
    console.error("[review] stats failed:", error);
    return Response.json({ error: "Review data is unavailable" }, { status: 500 });
  }
}
