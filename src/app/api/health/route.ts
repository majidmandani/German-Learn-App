import { sql } from "drizzle-orm";
import { getDatabaseFilePath, getDb, getSchemaVersion, isDatabaseOpen } from "@/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const db = getDb();
    await db.all(sql`select 1 as ok`);
    return Response.json({
      ok: true,
      database: {
        open: isDatabaseOpen(),
        schemaVersion: getSchemaVersion(),
        file: getDatabaseFilePath(),
      },
    });
  } catch (error) {
    // Full details stay in the server log; the response never exposes paths.
    console.error("[health] database check failed:", error);
    return Response.json({ ok: false }, { status: 500 });
  }
}
