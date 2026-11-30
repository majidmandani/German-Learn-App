import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { exerciseHistory } from "@/db/schema";
import {
  newId,
  now,
  optionalNonNegativeNumber,
  optionalString,
  requireEnum,
  requireLimit,
  requireString,
} from "./shared";

export const EXERCISE_TYPES = [
  "listening",
  "writing",
  "pronunciation",
  "mcq",
  "fill",
] as const;
export const EVALUATIONS = ["correct", "incorrect", "partial", "pending"] as const;

export type ExerciseType = (typeof EXERCISE_TYPES)[number];
export type Evaluation = (typeof EVALUATIONS)[number];

export type ExerciseRow = typeof exerciseHistory.$inferSelect;

export interface CreateExerciseInput {
  exerciseType: string;
  module: string;
  userAnswer?: string | null;
  expectedAnswer?: string | null;
  evaluation?: string;
  score?: number | null;
  attemptAt?: Date;
}

export const exerciseRepo = {
  /** Records one attempt. */
  async create(input: CreateExerciseInput): Promise<ExerciseRow> {
    const exerciseType = requireEnum(input.exerciseType, "exerciseType", EXERCISE_TYPES);
    const module = requireString(input.module, "module", 64);
    const userAnswer = optionalString(input.userAnswer, "userAnswer", 8000);
    const expectedAnswer = optionalString(input.expectedAnswer, "expectedAnswer", 8000);
    const evaluation = input.evaluation
      ? requireEnum(input.evaluation, "evaluation", EVALUATIONS)
      : ("pending" as Evaluation);
    const score = optionalNonNegativeNumber(input.score ?? null, "score");
    const attemptAt = input.attemptAt ?? now();
    const timestamp = now();
    const id = newId();

    getDb()
      .insert(exerciseHistory)
      .values({
        id,
        exerciseType,
        module,
        userAnswer,
        expectedAnswer,
        evaluation,
        score,
        attemptAt,
        createdAt: timestamp,
      })
      .run();

    const rows = await getDb()
      .select()
      .from(exerciseHistory)
      .where(eq(exerciseHistory.id, id))
      .limit(1);
    return rows[0];
  },

  /** Null-safe read for a single attempt. */
  async getById(id: string): Promise<ExerciseRow | null> {
    const normalized = requireString(id, "id", 64);
    const rows = await getDb()
      .select()
      .from(exerciseHistory)
      .where(eq(exerciseHistory.id, normalized))
      .limit(1);
    return rows[0] ?? null;
  },

  async listRecent(limit = 20): Promise<ExerciseRow[]> {
    const capped = requireLimit(limit, 20, 200);
    return getDb()
      .select()
      .from(exerciseHistory)
      .orderBy(desc(exerciseHistory.attemptAt))
      .limit(capped)
      .all();
  },

  async listByModule(module: string, limit = 20): Promise<ExerciseRow[]> {
    const normalized = requireString(module, "module", 64);
    const capped = requireLimit(limit, 20, 200);
    return getDb()
      .select()
      .from(exerciseHistory)
      .where(eq(exerciseHistory.module, normalized))
      .orderBy(desc(exerciseHistory.attemptAt))
      .limit(capped)
      .all();
  },

  async count(): Promise<number> {
    const rows = await getDb()
      .select({ total: sql<number>`count(*)` })
      .from(exerciseHistory)
      .all();
    return Number(rows[0]?.total ?? 0);
  },
};
