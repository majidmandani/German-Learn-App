import { and, asc, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { getDb, withTransaction } from "@/db";
import {
  dictionaryExamples,
  dictionaryEntries,
  flashcards,
  reviewLogs,
  reviewSessions,
  srsConfig,
  vocabulary,
  vocabularyListItems,
  vocabularyMeanings,
} from "@/db/schema";
import { NotFoundError, ValidationError } from "@/db/errors";
import {
  RATINGS,
  State,
  cardToRow,
  currentConfig,
  formatInterval,
  newCard,
  previewIntervals,
  reviewCard,
  rowToCard,
  type IntervalPreview,
  type ReviewRating,
} from "@/core/srs/fsrs";
import { newId, now, requireLimit, requireString } from "./shared";

/**
 * Flashcard review persistence and session orchestration.
 *
 * Scheduling itself lives in `@/core/srs/fsrs` (ts-fsrs); this file only stores
 * state, picks eligible cards and keeps sessions moving. Review history is
 * append-only — updating a flashcard never rewrites `review_logs`.
 */

export type {
  AnswerResult,
  ReviewCardView,
  ReviewHistory,
  ReviewSource,
  ReviewStats,
  SessionSummary,
  SessionView,
} from "@/core/srs/reviewTypes";

import type {
  AnswerResult,
  ReviewCardView,
  ReviewHistory,
  ReviewSource,
  ReviewStats,
  SessionSummary,
  SessionView,
} from "@/core/srs/reviewTypes";

export const REVIEW_SOURCES: ReviewSource[] = [
  "all",
  "favorites",
  "list",
  "difficult",
  "new",
  "due",
  "overdue",
];

/** Upper bound on one session so a huge pool cannot lock the UI. */
export const MAX_SESSION_CARDS = 200;

const DAY_MS = 86_400_000;

const startOfToday = (d: Date) =>
  new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
const endOfToday = (d: Date) => startOfToday(d) + DAY_MS - 1;
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/* ------------------------------------------------------------------ config */

export interface SrsConfig {
  algorithm: string;
  version: string;
  params: Record<string, unknown>;
}

export function ensureSrsConfig(): SrsConfig {
  const db = getDb();
  const existing = db.select().from(srsConfig).where(eq(srsConfig.id, 1)).limit(1).all();
  const config = currentConfig();

  if (existing.length === 0) {
    db.insert(srsConfig)
      .values({
        id: 1,
        algorithm: config.algorithm,
        version: config.version,
        paramsJson: JSON.stringify(config.params),
        updatedAt: new Date(),
      })
      .run();
    return config;
  }

  return {
    algorithm: existing[0].algorithm,
    version: existing[0].version,
    params: JSON.parse(existing[0].paramsJson) as Record<string, unknown>,
  };
}

/* ------------------------------------------------------------ card creation */

/** Creates missing scheduling rows for the given words (idempotent). */
export function ensureFlashcards(inputIds: string[]): number {
  const vocabularyIds = Array.from(new Set(inputIds));
  if (vocabularyIds.length === 0) return 0;
  const db = getDb();

  const existing = new Set(
    db
      .select({ vocabularyId: flashcards.vocabularyId })
      .from(flashcards)
      .where(inArray(flashcards.vocabularyId, vocabularyIds))
      .all()
      .map((row) => row.vocabularyId),
  );

  const missing = vocabularyIds.filter((id) => !existing.has(id));
  if (missing.length === 0) return 0;

  const timestamp = now();
  const rows = missing.map((vocabularyId) => {
    const card = newCard(timestamp);
    return {
      id: newId(),
      vocabularyId,
      ...cardToRow(card),
      createdAt: timestamp,
      algorithm: "FSRS",
    };
  });

  db.insert(flashcards).values(rows).onConflictDoNothing().run();
  return rows.length;
}

/* ------------------------------------------------------------- card views */

const STATE_LABELS: Record<number, string> = {
  [State.New]: "New",
  [State.Learning]: "Learning",
  [State.Review]: "Review",
  [State.Relearning]: "Relearning",
};

function buildCardViews(flashcardIds: string[], withPreview: boolean): ReviewCardView[] {
  if (flashcardIds.length === 0) return [];
  const db = getDb();
  const at = new Date();

  const cards = db
    .select()
    .from(flashcards)
    .where(inArray(flashcards.id, flashcardIds))
    .all();
  const byId = new Map(cards.map((card) => [card.id, card]));
  const vocabularyIds = cards.map((card) => card.vocabularyId);

  const words = vocabularyIds.length
    ? db.select().from(vocabulary).where(inArray(vocabulary.id, vocabularyIds)).all()
    : [];
  const wordById = new Map(words.map((word) => [word.id, word]));

  const meanings = vocabularyIds.length
    ? db
        .select()
        .from(vocabularyMeanings)
        .where(inArray(vocabularyMeanings.vocabularyId, vocabularyIds))
        .orderBy(asc(vocabularyMeanings.sortOrder))
        .all()
    : [];
  const meaningsByWord = new Map<string, string[]>();
  for (const row of meanings) {
    const list = meaningsByWord.get(row.vocabularyId) ?? [];
    list.push(row.english);
    meaningsByWord.set(row.vocabularyId, list);
  }

  const entryIds = words
    .map((word) => word.entryId)
    .filter((id): id is string => !!id);

  const examples = entryIds.length
    ? db
        .select()
        .from(dictionaryExamples)
        .where(inArray(dictionaryExamples.entryId, entryIds))
        .orderBy(asc(dictionaryExamples.position))
        .all()
    : [];
  const exampleByEntry = new Map<string, (typeof examples)[number]>();
  for (const row of examples) {
    if (!exampleByEntry.has(row.entryId)) exampleByEntry.set(row.entryId, row);
  }

  const entries = entryIds.length
    ? db
        .select({
          id: dictionaryEntries.id,
          plural: dictionaryEntries.plural,
          auxiliaryVerb: dictionaryEntries.auxiliaryVerb,
          pastParticiple: dictionaryEntries.pastParticiple,
          audioUrl: dictionaryEntries.audioUrl,
        })
        .from(dictionaryEntries)
        .where(inArray(dictionaryEntries.id, entryIds))
        .all()
    : [];
  const entryById = new Map(entries.map((entry) => [entry.id, entry]));

  const ordered: ReviewCardView[] = [];
  for (const flashcardId of flashcardIds) {
    const card = byId.get(flashcardId);
    if (!card) continue;
    const word = wordById.get(card.vocabularyId);
    if (!word) continue;

    const entry = word.entryId ? entryById.get(word.entryId) : undefined;
    const example = word.entryId ? exampleByEntry.get(word.entryId) : undefined;
    const meaningsForWord = meaningsByWord.get(word.id) ?? [];

    ordered.push({
      flashcardId: card.id,
      vocabularyId: card.vocabularyId,
      entryId: word.entryId,
      german: word.german,
      article: word.article,
      ipa: word.ipa,
      wordType: word.wordType,
      english: meaningsForWord[0] ?? null,
      meanings: meaningsForWord,
      state: card.state,
      stateLabel: STATE_LABELS[card.state] ?? "New",
      dueAt: card.dueAt.toISOString(),
      lastReviewAt: card.lastReviewAt ? card.lastReviewAt.toISOString() : null,
      reps: card.reps,
      lapses: card.lapses,
      stability: card.stability,
      difficulty: card.difficulty,
      preview: withPreview
        ? previewIntervals(rowToCard(card), at).map((item) => ({
            ...item,
            due: item.due,
          }))
        : [],
      example: example
        ? { german: example.german, english: example.english }
        : null,
      grammar: {
        plural: word.plural ?? entry?.plural ?? null,
        auxiliary: entry?.auxiliaryVerb ?? null,
        pastParticiple: entry?.pastParticiple ?? null,
      },
      audioUrl: entry?.audioUrl ?? null,
    });
  }
  return ordered;
}

/* ------------------------------------------------------------------ stats */

export function getReviewStats(): ReviewStats {
  const db = getDb();
  const at = new Date();
  const todayStart = startOfToday(at);
  const todayEnd = endOfToday(at);

  // Every saved word gets a scheduling row, so the numbers below describe the
  // whole vocabulary rather than a partially initialised subset.
  const allWords = db.select({ id: vocabulary.id }).from(vocabulary).all();
  ensureFlashcards(allWords.map((row) => row.id));

  const count = (where?: SQL) =>
    Number(
      db.select({ value: sql<number>`count(*)` }).from(flashcards).where(where).all()[0].value ??
        0,
    );

  const dueToday = count(sql`due_at <= ${todayEnd}`);
  const overdue = count(
    and(sql`due_at < ${todayStart}`, isNotNull(flashcards.lastReviewAt)),
  );
  const newCards = count(
    and(sql`state = ${State.New}`, sql`last_review_at IS NULL`),
  );
  const totalScheduled = count(sql`1 = 1`);

  const reviewedToday = Number(
    db
      .select({ value: sql<number>`count(*)` })
      .from(reviewLogs)
      .where(sql`reviewed_at >= ${todayStart}`)
      .all()[0].value ?? 0,
  );

  // Due counts for the next 7 days (today first), from real due dates.
  const upcoming = db.all(sql`
    SELECT strftime('%Y-%m-%d', due_at / 1000, 'unixepoch', 'localtime') AS day,
           count(*) AS n
    FROM flashcards
    WHERE due_at <= ${todayEnd + 7 * 86_400_000}
    GROUP BY day
    ORDER BY day
  `) as Array<{ day: string; n: number | string }>;

  const dueByDay = upcoming.map((row) => ({ date: row.day, count: Number(row.n) }));

  return {
    dueToday,
    overdue,
    newCards,
    reviewedToday,
    totalScheduled,
    totalVocabulary: allWords.length,
    dueByDay,
  };
}

export function getReviewHistory(): ReviewHistory {
  const db = getDb();
  const at = new Date();
  const todayStart = startOfToday(at);

  const totalReviews = Number(
    db.select({ value: sql<number>`count(*)` }).from(reviewLogs).all()[0].value ?? 0,
  );
  const reviewsToday = Number(
    db
      .select({ value: sql<number>`count(*)` })
      .from(reviewLogs)
      .where(sql`reviewed_at >= ${todayStart}`)
      .all()[0].value ?? 0,
  );

  const byRating = db
    .select({ rating: reviewLogs.rating, n: sql<number>`count(*)` })
    .from(reviewLogs)
    .groupBy(reviewLogs.rating)
    .all();
  const ratingCounts: Record<string, number> = {};
  let againCount = 0;
  for (const row of byRating) {
    ratingCounts[String(row.rating)] = Number(row.n);
    if (row.rating === 1) againCount = Number(row.n);
  }
  const retentionRate = totalReviews > 0 ? (totalReviews - againCount) / totalReviews : null;

  // Streak over distinct review days.
  const days = db
    .all(sql`
      SELECT DISTINCT strftime('%Y-%m-%d', reviewed_at / 1000, 'unixepoch', 'localtime') AS day
      FROM review_logs
      ORDER BY day DESC
      LIMIT 400
    `) as Array<{ day: string }>;
  const daySet = new Set(days.map((row) => row.day));
  let streakDays = 0;
  if (daySet.size > 0) {
    const probe = new Date(at);
    if (!daySet.has(dayKey(at))) probe.setDate(probe.getDate() - 1);
    while (daySet.has(dayKey(probe))) {
      streakDays += 1;
      probe.setDate(probe.getDate() - 1);
    }
  }

  const dailyRows = db.all(sql`
    SELECT strftime('%Y-%m-%d', reviewed_at / 1000, 'unixepoch', 'localtime') AS day,
           count(*) AS n
    FROM review_logs
    WHERE reviewed_at >= ${todayStart - 13 * 86_400_000}
    GROUP BY day
    ORDER BY day
  `) as Array<{ day: string; n: number | string }>;

  return {
    totalReviews,
    reviewsToday,
    streakDays,
    retentionRate,
    againCount,
    ratingCounts,
    daily: dailyRows.map((row) => ({ date: row.day, count: Number(row.n) })),
  };
}

/* --------------------------------------------------------------- sessions */

const parseQueue = (raw: string): string[] => {
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

function summarize(row: typeof reviewSessions.$inferSelect): SessionSummary {
  const queue = parseQueue(row.cardIds);
  return {
    id: row.id,
    source: row.source,
    status: row.status,
    total: queue.length,
    position: row.position,
    reviewedCount: row.reviewedCount,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function eligibleIds(
  source: ReviewSource,
  listId: string | null,
  entryId: string | null,
  at: Date,
): Promise<string[]> {
  const db = getDb();

  if (source === "entry") {
    if (!entryId) throw new ValidationError("entryId is required for the entry source");
    const words = db
      .select({ id: vocabulary.id })
      .from(vocabulary)
      .where(eq(vocabulary.entryId, entryId))
      .all();
    if (words.length === 0) throw new ValidationError("that word is not saved yet");
    ensureFlashcards(words.map((row) => row.id));
    const cards = db
      .select({ id: flashcards.id })
      .from(flashcards)
      .where(inArray(flashcards.vocabularyId, words.map((row) => row.id)))
      .all();
    return cards.map((row) => row.id);
  }

  if (source === "due" || source === "overdue") {
    // Scheduling rows must exist before "due" can mean anything — the same
    // initialisation the review dashboard performs on load.
    const allWords = db.select({ id: vocabulary.id }).from(vocabulary).all();
    ensureFlashcards(allWords.map((row) => row.id));

    const todayStart = startOfToday(at);
    const rows =
      source === "due"
        ? db
            .select({ id: flashcards.id })
            .from(flashcards)
            .where(sql`due_at <= ${at.getTime()}`)
            .all()
        : db
            .select({ id: flashcards.id })
            .from(flashcards)
            .where(and(sql`due_at < ${todayStart}`, isNotNull(flashcards.lastReviewAt)))
            .all();
    return rows.map((row) => row.id);
  }

  // Pool sources start from saved vocabulary and always have a scheduling row.
  let wordIds: string[];
  if (source === "favorites") {
    wordIds = db
      .select({ id: vocabulary.id })
      .from(vocabulary)
      .where(eq(vocabulary.favorite, true))
      .all()
      .map((row) => row.id);
  } else if (source === "difficult") {
    wordIds = db
      .select({ id: vocabulary.id })
      .from(vocabulary)
      .where(eq(vocabulary.learningStatus, "difficult"))
      .all()
      .map((row) => row.id);
  } else if (source === "list") {
    if (!listId) throw new ValidationError("listId is required for the list source");
    wordIds = db
      .select({ vocabularyId: vocabularyListItems.vocabularyId })
      .from(vocabularyListItems)
      .where(eq(vocabularyListItems.listId, requireString(listId, "listId", 64)))
      .all()
      .map((row) => row.vocabularyId);
  } else {
    wordIds = db.select({ id: vocabulary.id }).from(vocabulary).all().map((row) => row.id);
  }

  if (wordIds.length === 0) return [];
  ensureFlashcards(wordIds);

  const cards = db
    .select({ id: flashcards.id, state: flashcards.state, last: flashcards.lastReviewAt, due: flashcards.dueAt })
    .from(flashcards)
    .where(inArray(flashcards.vocabularyId, wordIds))
    .all();

  if (source === "new") {
    return cards
      .filter((card) => card.state === State.New && card.last === null)
      .map((card) => card.id);
  }

  const todayEnd = endOfToday(at);
  return cards.filter((card) => card.due.getTime() <= todayEnd).map((card) => card.id);
}

export async function createSession(input: {
  source: ReviewSource;
  listId?: string | null;
  entryId?: string | null;
}): Promise<SessionView | null> {
  const at = new Date();
  ensureSrsConfig();

  const ids = await eligibleIds(input.source, input.listId ?? null, input.entryId ?? null, at);
  if (ids.length === 0) return null;

  // Most overdue first; stable, so tests can assert the order.
  const dueBy = new Map(
    getDb()
      .select({ id: flashcards.id, due: flashcards.dueAt })
      .from(flashcards)
      .where(inArray(flashcards.id, ids))
      .all()
      .map((row) => [row.id, row.due.getTime()]),
  );
  const queue = [...ids]
    .sort((a, b) => (dueBy.get(a) ?? 0) - (dueBy.get(b) ?? 0))
    .slice(0, MAX_SESSION_CARDS);

  const id = newId();
  getDb()
    .insert(reviewSessions)
    .values({
      id,
      source: input.source,
      listId: input.listId ?? null,
      cardIds: JSON.stringify(queue),
      position: 0,
      status: "running",
      startedAt: at,
      reviewedCount: 0,
    })
    .run();

  return getSession(id);
}

export function getSession(id: string): SessionView {
  const normalized = requireString(id, "id", 64);
  const rows = getDb()
    .select()
    .from(reviewSessions)
    .where(eq(reviewSessions.id, normalized))
    .limit(1)
    .all();
  if (rows.length === 0) throw new NotFoundError("review session", normalized);

  const row = rows[0];
  const queue = parseQueue(row.cardIds);
  const currentId = row.position < queue.length ? queue[row.position] : null;
  const card = currentId ? (buildCardViews([currentId], true)[0] ?? null) : null;

  return {
    session: summarize(row),
    card,
    completed: row.status !== "running" || row.position >= queue.length,
  };
}

export function answerSession(input: {
  sessionId: string;
  cardId: string;
  rating: number;
  durationMs?: number | null;
}): AnswerResult {
  const at = new Date();
  const sessionId = requireString(input.sessionId, "sessionId", 64);
  const rating = input.rating;
  if (!RATINGS.includes(rating as ReviewRating)) {
    throw new ValidationError("rating must be 1 (Again), 2 (Hard), 3 (Good) or 4 (Easy)");
  }

  return withTransaction((db) => {
    const rows = db
      .select()
      .from(reviewSessions)
      .where(eq(reviewSessions.id, sessionId))
      .limit(1)
      .all();
    if (rows.length === 0) throw new NotFoundError("review session", sessionId);
    const session = rows[0];

    if (session.status !== "running") {
      throw new ValidationError("this session has already finished");
    }

    const queue = parseQueue(session.cardIds);
    // Guards against a double submit: the queue pointer must still be on the
    // card the client is answering.
    if (session.position >= queue.length || queue[session.position] !== input.cardId) {
      throw new ValidationError("this card was already answered");
    }

    const cardRows = db
      .select()
      .from(flashcards)
      .where(eq(flashcards.id, input.cardId))
      .limit(1)
      .all();
    if (cardRows.length === 0) throw new NotFoundError("flashcard", input.cardId);
    const flashcard = cardRows[0];

    const previous = {
      state: flashcard.state,
      dueAt: flashcard.dueAt,
      stability: flashcard.stability,
    };

    const outcome = reviewCard(rowToCard(flashcard), rating as ReviewRating, at);
    const next = cardToRow(outcome.card);

    db.update(flashcards)
      .set({ ...next, updatedAt: at })
      .where(eq(flashcards.id, flashcard.id))
      .run();

    db.insert(reviewLogs)
      .values({
        id: newId(),
        sessionId,
        flashcardId: flashcard.id,
        vocabularyId: flashcard.vocabularyId,
        rating,
        reviewedAt: at,
        prevState: previous.state,
        prevDueAt: previous.dueAt,
        prevStability: previous.stability,
        nextState: outcome.card.state,
        nextDueAt: outcome.card.due,
        nextStability: outcome.card.stability,
        elapsedDays: outcome.log.elapsed_days,
        scheduledDays: outcome.log.scheduled_days,
        durationMs: input.durationMs ?? null,
      })
      .run();

    const position = session.position + 1;
    const completed = position >= queue.length;
    db.update(reviewSessions)
      .set({
        position,
        reviewedCount: session.reviewedCount + 1,
        status: completed ? "completed" : "running",
        finishedAt: completed ? at : null,
      })
      .where(eq(reviewSessions.id, sessionId))
      .run();

    const updated = db
      .select()
      .from(reviewSessions)
      .where(eq(reviewSessions.id, sessionId))
      .limit(1)
      .all()[0];
    const nextId = position < queue.length ? queue[position] : null;

    return {
      session: summarize(updated),
      card: nextId ? (buildCardViews([nextId], true)[0] ?? null) : null,
      completed,
      nextDueAt: outcome.card.due.toISOString(),
      nextIntervalLabel: formatInterval(outcome.card.due, at),
    };
  });
}

/** Leaves a running session without discarding submitted reviews. */
export function finishSession(id: string, status: "exited" | "completed" = "exited"): SessionSummary {
  const sessionId = requireString(id, "id", 64);
  const rows = getDb()
    .select()
    .from(reviewSessions)
    .where(eq(reviewSessions.id, sessionId))
    .limit(1)
    .all();
  if (rows.length === 0) throw new NotFoundError("review session", sessionId);

  if (rows[0].status === "running") {
    getDb()
      .update(reviewSessions)
      .set({ status, finishedAt: new Date() })
      .where(eq(reviewSessions.id, sessionId))
      .run();
  }

  const updated = getDb()
    .select()
    .from(reviewSessions)
    .where(eq(reviewSessions.id, sessionId))
    .limit(1)
    .all()[0];
  return summarize(updated);
}

/** Recent sessions for the dashboard. */
export function listRecentSessions(limit = 5): SessionSummary[] {
  const capped = requireLimit(limit, 5, 20);
  return getDb()
    .select()
    .from(reviewSessions)
    .orderBy(desc(reviewSessions.startedAt))
    .limit(capped)
    .all()
    .map(summarize);
}
