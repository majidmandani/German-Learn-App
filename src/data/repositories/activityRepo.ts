import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { learningActivity } from "@/db/schema";
import { newId, now, optionalString, requireLimit, requireString } from "./shared";

export interface ActivityInput {
  module: string;
  activityType: string;
  subjectId?: string | null;
  title: string;
  detail?: string | null;
  occurredAt?: Date;
}

export const activityRepo = {
  /** Appends one event to the chronological history. */
  async add(input: ActivityInput): Promise<typeof learningActivity.$inferSelect> {
    const module = requireString(input.module, "module", 64);
    const activityType = requireString(input.activityType, "activityType", 64);
    const title = requireString(input.title, "title", 300);
    const detail = optionalString(input.detail ?? null, "detail", 1000);
    const subjectId = optionalString(input.subjectId ?? null, "subjectId", 120);
    const occurredAt = input.occurredAt ?? now();
    const timestamp = now();
    const id = newId();

    getDb()
      .insert(learningActivity)
      .values({
        id,
        module,
        activityType,
        subjectId,
        title,
        detail,
        occurredAt,
        createdAt: timestamp,
      })
      .run();

    const rows = await getDb()
      .select()
      .from(learningActivity)
      .where(eq(learningActivity.id, id))
      .limit(1);
    return rows[0];
  },

  /** Newest first. */
  async listRecent(limit = 20): Promise<Array<typeof learningActivity.$inferSelect>> {
    const capped = requireLimit(limit, 20, 200);
    return getDb()
      .select()
      .from(learningActivity)
      .orderBy(desc(learningActivity.occurredAt))
      .limit(capped)
      .all();
  },

  async countByModule(module: string): Promise<number> {
    const normalized = requireString(module, "module", 64);
    const rows = getDb()
      .select({ total: sql<number>`count(*)` })
      .from(learningActivity)
      .where(eq(learningActivity.module, normalized))
      .all();
    return Number(rows[0]?.total ?? 0);
  },

  async count(): Promise<number> {
    const rows = getDb()
      .select({ total: sql<number>`count(*)` })
      .from(learningActivity)
      .all();
    return Number(rows[0]?.total ?? 0);
  },
};
