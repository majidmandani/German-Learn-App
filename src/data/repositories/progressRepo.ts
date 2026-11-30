import { and, desc, eq, isNull } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import { learningProgress } from "@/db/schema";
import { NotFoundError } from "@/db/errors";
import {
  newId,
  now,
  optionalNonNegativeNumber,
  optionalString,
  requireEnum,
  requireLimit,
  requireString,
} from "./shared";

export const PROGRESS_STATUSES = [
  "not_started",
  "in_progress",
  "completed",
] as const;

export type ProgressStatus = (typeof PROGRESS_STATUSES)[number];

export interface ProgressInput {
  module: string;
  activityType: string;
  subjectId?: string | null;
  status?: ProgressStatus;
  score?: number | null;
  timeSpentSeconds?: number;
  attemptCount?: number;
  completedAt?: Date | null;
}

const matchesSubject = (module: string, activityType: string, subjectId: string | null) =>
  subjectId === null
    ? and(
        eq(learningProgress.module, module),
        eq(learningProgress.activityType, activityType),
        isNull(learningProgress.subjectId),
      )
    : and(
        eq(learningProgress.module, module),
        eq(learningProgress.activityType, activityType),
        eq(learningProgress.subjectId, subjectId),
      );

export const progressRepo = {
  /**
   * Inserts or updates the single row for (module, activityType, subjectId),
   * accumulating time and attempts. Runs in one transaction so counters can
   * never drift apart from the status.
   */
  async upsert(input: ProgressInput): Promise<typeof learningProgress.$inferSelect> {
    const module = requireString(input.module, "module", 64);
    const activityType = requireString(input.activityType, "activityType", 64);
    const subjectId = optionalString(input.subjectId ?? null, "subjectId", 120);
    const status = input.status
      ? requireEnum(input.status, "status", PROGRESS_STATUSES)
      : ("not_started" as ProgressStatus);
    const score = optionalNonNegativeNumber(input.score ?? null, "score");
    const timeSpent = optionalNonNegativeNumber(
      input.timeSpentSeconds ?? 0,
      "timeSpentSeconds",
    ) ?? 0;
    const attempts = optionalNonNegativeNumber(
      input.attemptCount ?? 0,
      "attemptCount",
    ) ?? 0;

    return withTransaction((db) => {
      const existing = db
        .select()
        .from(learningProgress)
        .where(matchesSubject(module, activityType, subjectId))
        .limit(1)
        .all();

      const timestamp = now();

      if (existing.length > 0) {
        const current = existing[0];
        const next = {
          status,
          score: score ?? current.score,
          timeSpentSeconds: current.timeSpentSeconds + timeSpent,
          attemptCount: current.attemptCount + attempts,
          completedAt:
            input.completedAt === undefined ? current.completedAt : input.completedAt,
          updatedAt: timestamp,
        };
        db.update(learningProgress)
          .set(next)
          .where(eq(learningProgress.id, current.id))
          .run();
        return db
          .select()
          .from(learningProgress)
          .where(eq(learningProgress.id, current.id))
          .all()[0];
      }

      const id = newId();
      db.insert(learningProgress)
        .values({
          id,
          module,
          activityType,
          subjectId,
          status,
          score,
          timeSpentSeconds: timeSpent,
          attemptCount: attempts,
          completedAt: input.completedAt ?? null,
          createdAt: timestamp,
          updatedAt: timestamp,
        })
        .run();

      return db
        .select()
        .from(learningProgress)
        .where(eq(learningProgress.id, id))
        .all()[0];
    });
  },

  /** Null when nothing has been recorded for that subject yet. */
  async getBySubject(
    module: string,
    activityType: string,
    subjectId: string | null,
  ): Promise<typeof learningProgress.$inferSelect | null> {
    const rows = await getDb()
      .select()
      .from(learningProgress)
      .where(matchesSubject(module, activityType, subjectId))
      .limit(1);
    return rows[0] ?? null;
  },

  async listByModule(module: string, limit = 50): Promise<Array<typeof learningProgress.$inferSelect>> {
    const normalized = requireString(module, "module", 64);
    const capped = requireLimit(limit, 50, 200);
    return getDb()
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.module, normalized))
      .orderBy(desc(learningProgress.updatedAt))
      .limit(capped)
      .all();
  },

  /** Updates an existing row; throws when it does not exist. */
  async update(
    id: string,
    patch: Partial<ProgressInput>,
  ): Promise<typeof learningProgress.$inferSelect> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.id, normalized))
      .limit(1);
    if (rows.length === 0) throw new NotFoundError("learning progress", normalized);

    const set: Partial<typeof learningProgress.$inferInsert> = { updatedAt: now() };
    if (patch.status !== undefined) {
      set.status = requireEnum(patch.status, "status", PROGRESS_STATUSES);
    }
    if (patch.score !== undefined) {
      set.score = optionalNonNegativeNumber(patch.score, "score");
    }
    if (patch.timeSpentSeconds !== undefined) {
      set.timeSpentSeconds =
        optionalNonNegativeNumber(patch.timeSpentSeconds, "timeSpentSeconds") ?? 0;
    }
    if (patch.attemptCount !== undefined) {
      set.attemptCount =
        optionalNonNegativeNumber(patch.attemptCount, "attemptCount") ?? 0;
    }
    if (patch.completedAt !== undefined) set.completedAt = patch.completedAt;

    getDb().update(learningProgress).set(set).where(eq(learningProgress.id, normalized)).run();

    const updated = await getDb()
      .select()
      .from(learningProgress)
      .where(eq(learningProgress.id, normalized))
      .limit(1);
    return updated[0];
  },
};
