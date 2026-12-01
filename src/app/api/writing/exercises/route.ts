import type { NextRequest } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { writingExercises } from "@/db/schema";
import { ValidationError } from "@/db";
import { requireString } from "@/data/repositories/shared";

export const dynamic = "force-dynamic";

interface ExerciseRow {
  id: string;
  cefrLevel: string;
  topic: string;
  taskType: string;
  grammarFocus: string[];
  targetVocabulary: string[];
  minWords: number | null;
  maxWords: number | null;
  instructions: string | null;
  templateKey: string | null;
  source: string;
  createdAt: string;
}

const parseList = (raw: string | null): string[] => {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
};

function toView(row: typeof writingExercises.$inferSelect): ExerciseRow {
  return {
    id: row.id,
    cefrLevel: row.cefrLevel,
    topic: row.topic,
    taskType: row.taskType,
    grammarFocus: parseList(row.grammarFocus),
    targetVocabulary: parseList(row.targetVocabulary),
    minWords: row.minWords,
    maxWords: row.maxWords,
    instructions: row.instructions,
    templateKey: row.templateKey,
    source: row.source,
    createdAt: row.createdAt.toISOString(),
  };
}

/** GET /api/writing/exercises?level=A1 — recent exercises (optionally by level). */
export async function GET(request: NextRequest) {
  const level = request.nextUrl.searchParams.get("level")?.trim();

  try {
    const rows = getDb()
      .select()
      .from(writingExercises)
      .where(level ? eq(writingExercises.cefrLevel, level) : undefined)
      .orderBy(desc(writingExercises.createdAt))
      .limit(50)
      .all();

    return Response.json({ exercises: rows.map(toView) });
  } catch (error) {
    console.error("[writing/exercises] list failed:", error);
    return Response.json({ error: "Exercises are unavailable" }, { status: 500 });
  }
}

/**
 * POST /api/writing/exercises — create an exercise from a validated brief.
 * Content only: no evaluation happens here.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    const cefrLevel = requireString(body.cefrLevel, "cefrLevel", 4);
    if (!/^[A-C][12]$/.test(cefrLevel)) {
      throw new ValidationError("cefrLevel must be one of A1, A2, B1, B2, C1, C2");
    }
    const topic = requireString(body.topic, "topic", 200);
    const taskType = requireString(body.taskType, "taskType", 80);

    const grammarFocus = Array.isArray(body.grammarFocus)
      ? (body.grammarFocus as unknown[]).filter((v): v is string => typeof v === "string").slice(0, 20)
      : [];
    const targetVocabulary = Array.isArray(body.targetVocabulary)
      ? (body.targetVocabulary as unknown[])
          .filter((v): v is string => typeof v === "string")
          .slice(0, 40)
      : [];

    const minWords = typeof body.minWords === "number" ? Math.max(0, Math.trunc(body.minWords)) : null;
    const maxWords = typeof body.maxWords === "number" ? Math.max(0, Math.trunc(body.maxWords)) : null;
    if (minWords !== null && maxWords !== null && maxWords < minWords) {
      throw new ValidationError("maxWords must be greater than or equal to minWords");
    }

    const instructions =
      typeof body.instructions === "string" && body.instructions.trim()
        ? body.instructions.trim().slice(0, 2000)
        : null;

    const id = `wex-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    getDb()
      .insert(writingExercises)
      .values({
        id,
        cefrLevel,
        topic,
        taskType,
        grammarFocus: JSON.stringify(grammarFocus),
        targetVocabulary: JSON.stringify(targetVocabulary),
        minWords,
        maxWords,
        instructions,
        templateKey: typeof body.templateKey === "string" ? body.templateKey : null,
        source: body.templateKey ? "template" : "custom",
        createdAt: new Date(),
      })
      .run();

    const row = getDb()
      .select()
      .from(writingExercises)
      .where(eq(writingExercises.id, id))
      .limit(1)
      .all()[0];

    return Response.json({ exercise: toView(row) }, { status: 201 });
  } catch (error) {
    if (error instanceof ValidationError) {
      return Response.json({ error: error.message }, { status: 400 });
    }
    console.error("[writing/exercises] create failed:", error);
    return Response.json({ error: "The exercise could not be created" }, { status: 500 });
  }
}

export { sql };
