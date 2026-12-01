import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb, getSchemaVersion, migrations, ValidationError } from "@/db";
import { flashcards, reviewLogs, reviewSessions, vocabulary } from "@/db/schema";
import { importDictionary } from "@/dictionary/importer";
import { KAIKKI_DE } from "@/dictionary/sources";
import { patchDictionaryEntry, getDictionaryEntry } from "@/dictionary/entry";
import { searchDictionary } from "@/dictionary/search";
import {
  FSRSVersion,
  Rating,
  State,
  formatInterval,
  newCard,
  previewIntervals,
  reviewCard,
} from "@/core/srs/fsrs";
import {
  answerSession,
  createSession,
  ensureFlashcards,
  finishSession,
  getSession,
  getReviewHistory,
  getReviewStats,
} from "@/data/repositories/reviewRepo";
import { vocabularyListsRepo } from "@/data/repositories/vocabularyListsRepo";
import { createTestDatabase, reopenDatabase, type TestDatabase } from "./helpers/testDb";

const SAMPLE = path.join(process.cwd(), "tests/fixtures/kaikki-sample.jsonl");

const entryIdFor = (headword: string): string => {
  const match = searchDictionary({ query: headword, limit: 20 }).results.find(
    (result) => result.headword === headword,
  );
  if (!match) throw new Error(`no entry for ${headword}`);
  return match.entryId;
};

const saveWord = (headword: string, extra: Record<string, unknown> = {}) =>
  patchDictionaryEntry({
    entryId: entryIdFor(headword),
    addToVocabulary: true,
    ...extra,
  } as never);

const HOUR = 3_600_000;
const DAY = 86_400_000;

describe("FSRS scheduling (ts-fsrs)", () => {
  it("documents the algorithm actually in use", () => {
    expect(FSRSVersion).toBeTruthy();
    expect(typeof FSRSVersion).toBe("string");
  });

  it("creates a new card that is due immediately", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    const card = newCard(now);
    expect(card.state).toBe(State.New);
    expect(card.reps).toBe(0);
    expect(card.lapses).toBe(0);
    expect(card.due.getTime()).toBe(now.getTime());
  });

  it("moves a new card into learning on the first Good rating", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    const outcome = reviewCard(newCard(now), Rating.Good, now);

    expect(outcome.card.reps).toBe(1);
    expect(outcome.card.state).toBe(State.Learning);
    expect(outcome.card.due.getTime()).toBeGreaterThan(now.getTime());
    expect(outcome.card.stability).toBeGreaterThan(0);
    expect(outcome.log.rating).toBe(Rating.Good);
  });

  it("orders the preview intervals Again ≤ Hard ≤ Good ≤ Easy", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    const previews = previewIntervals(newCard(now), now);

    expect(previews.map((item) => item.rating)).toEqual([
      Rating.Again,
      Rating.Hard,
      Rating.Good,
      Rating.Easy,
    ]);
    const days = previews.map((item) => item.days);
    for (let index = 1; index < days.length; index += 1) {
      expect(days[index]).toBeGreaterThanOrEqual(days[index - 1]);
    }
    expect(previews[0].days).toBeLessThan(previews[3].days);
  });

  it("grows stability across repeated successful reviews", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    let card = newCard(now);
    let cursor = now;
    let firstStability = 0;

    for (let index = 0; index < 6; index += 1) {
      const outcome = reviewCard(card, Rating.Good, cursor);
      card = outcome.card;
      if (index === 0) firstStability = card.stability;
      cursor = new Date(cursor.getTime() + 3 * DAY);
    }

    expect(card.state).toBe(State.Review);
    expect(card.reps).toBe(6);
    expect(card.stability).toBeGreaterThan(firstStability);
    expect(card.due.getTime()).toBeGreaterThan(cursor.getTime() - 3 * DAY);
  });

  it("records a lapse when a review card is rated Again", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    let card = newCard(now);
    let cursor = now;
    for (let index = 0; index < 4; index += 1) {
      card = reviewCard(card, Rating.Good, cursor).card;
      cursor = new Date(cursor.getTime() + 5 * DAY);
    }
    expect(card.state).toBe(State.Review);

    const lapsed = reviewCard(card, Rating.Again, cursor);
    expect(lapsed.card.lapses).toBe(card.lapses + 1);
    expect(lapsed.card.state).toBe(State.Relearning);
    expect(lapsed.card.due.getTime()).toBeLessThanOrEqual(cursor.getTime() + DAY);
  });

  it("keeps the same review deterministic for a fixed clock", () => {
    const now = new Date("2026-03-05T10:00:00Z");
    const card = newCard(now);
    const a = reviewCard(card, Rating.Hard, now);
    const b = reviewCard(card, Rating.Hard, now);
    expect(a.card.due.getTime()).toBe(b.card.due.getTime());
    expect(a.card.stability).toBe(b.card.stability);
  });

  it("formats intervals without inventing precision", () => {
    const now = new Date("2026-01-01T09:00:00Z");
    expect(formatInterval(new Date(now.getTime() - 2 * HOUR), now)).toMatch(/overdue/);
    expect(formatInterval(now, now)).toBe("due now");
    expect(formatInterval(new Date(now.getTime() + 30 * 60_000), now)).toBe("in 30 min");
    expect(formatInterval(new Date(now.getTime() + 2 * DAY), now)).toBe("in 2 days");
    expect(formatInterval(new Date(now.getTime() + DAY + 3 * HOUR), now)).toBe("tomorrow");
  });
});

describe("flashcard creation and sessions", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("creates exactly one scheduling record per saved word", async () => {
    await saveWord("Haus");
    const word = getDb().select().from(vocabulary).all()[0];

    expect(ensureFlashcards([word.id, word.id])).toBe(1);
    expect(ensureFlashcards([word.id])).toBe(0);

    const cards = getDb().select().from(flashcards).all();
    expect(cards).toHaveLength(1);
    expect(cards[0].vocabularyId).toBe(word.id);

    expect(() =>
      getDb()
        .insert(flashcards)
        .values({
          id: "duplicate",
          vocabularyId: word.id,
          dueAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .run(),
    ).toThrow();
  });

  it("returns null when a source has nothing eligible", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "overdue" });
    expect(view).toBeNull();
  });

  it("selects new words that have never been reviewed", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    const view = await createSession({ source: "new" });
    expect(view).not.toBeNull();
    expect(view!.session.total).toBe(2);
    expect(view!.card?.stateLabel).toBe("New");
  });

  it("filters a session by favourites", async () => {
    await saveWord("Haus", { favorite: true });
    await saveWord("gehen", { favorite: false });

    const view = await createSession({ source: "favorites" });
    expect(view!.session.total).toBe(1);
    expect(view!.card?.german).toBe("Haus");
  });

  it("filters a session by a custom list", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    const list = await vocabularyListsRepo.create({ name: "Review subset" });
    await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId: entryIdFor("Haus"),
      german: "Haus",
    });

    const view = await createSession({ source: "list", listId: list.id });
    expect(view!.session.total).toBe(1);
    expect(view!.card?.german).toBe("Haus");

    await expect(createSession({ source: "list" })).rejects.toBeInstanceOf(ValidationError);
  });

  it("filters a session by difficult words", async () => {
    await saveWord("Haus", { status: "difficult" });
    await saveWord("gehen", { status: "learning" });

    const view = await createSession({ source: "difficult" });
    expect(view!.session.total).toBe(1);
    expect(view!.card?.german).toBe("Haus");
  });

  it("queues a single word for a dictionary entry review", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "entry", entryId: entryIdFor("Haus") });
    expect(view!.session.total).toBe(1);
    expect(view!.session.source).toBe("entry");

    await expect(
      createSession({ source: "entry", entryId: "missing-entry" }),
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("queues the most overdue cards first", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    ensureFlashcards(
      getDb()
        .select({ id: vocabulary.id })
        .from(vocabulary)
        .all()
        .map((row) => row.id),
    );
    const cards = getDb().select().from(flashcards).all();
    expect(cards).toHaveLength(2);
    const older = cards[0];
    getDb()
      .update(flashcards)
      .set({ dueAt: new Date(Date.now() - 3 * DAY) })
      .where(eq(flashcards.id, older.id))
      .run();

    const view = await createSession({ source: "due" });
    expect(view!.card?.flashcardId).toBe(older.id);
  });

  it("selects overdue cards but not cards that are merely due today", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    ensureFlashcards(
      getDb()
        .select({ id: vocabulary.id })
        .from(vocabulary)
        .all()
        .map((row) => row.id),
    );
    const cards = getDb().select().from(flashcards).all();
    expect(cards).toHaveLength(2);
    getDb()
      .update(flashcards)
      .set({ dueAt: new Date(Date.now() - 2 * DAY), lastReviewAt: new Date(Date.now() - 3 * DAY) })
      .where(eq(flashcards.id, cards[0].id))
      .run();

    const overdue = await createSession({ source: "overdue" });
    expect(overdue!.session.total).toBe(1);
    expect(overdue!.card?.flashcardId).toBe(cards[0].id);

    const due = await createSession({ source: "due" });
    expect(due!.session.total).toBe(2);
  });
});

describe("review sessions", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("walks through every card and completes", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    const view = await createSession({ source: "new" });
    const sessionId = view!.session.id;

    let current = view!;
    expect(current.session.position).toBe(0);
    expect(current.session.total).toBe(2);

    for (let index = 0; index < 2; index += 1) {
      const answer = answerSession({
        sessionId,
        cardId: current.card!.flashcardId,
        rating: Rating.Good,
        durationMs: 1500,
      });
      current = { session: answer.session, card: answer.card, completed: answer.completed };
      expect(answer.nextIntervalLabel).toBeTruthy();
    }

    expect(current.completed).toBe(true);
    expect(current.card).toBeNull();
    expect(current.session.status).toBe("completed");
    expect(current.session.reviewedCount).toBe(2);
    expect(current.session.position).toBe(2);
    expect(getDb().select().from(reviewLogs).all()).toHaveLength(2);
  });

  it("rejects a second rating for the same card", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "new" });
    const cardId = view!.card!.flashcardId;

    answerSession({ sessionId: view!.session.id, cardId, rating: Rating.Good });
    expect(() =>
      answerSession({ sessionId: view!.session.id, cardId, rating: Rating.Easy }),
    ).toThrow(ValidationError);

    expect(getDb().select().from(reviewLogs).all()).toHaveLength(1);
  });

  it("rejects an invalid rating", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "new" });
    expect(() =>
      answerSession({
        sessionId: view!.session.id,
        cardId: view!.card!.flashcardId,
        rating: 9,
      }),
    ).toThrow(ValidationError);
  });

  it("keeps submitted reviews when a session is exited early", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    const view = await createSession({ source: "new" });

    answerSession({
      sessionId: view!.session.id,
      cardId: view!.card!.flashcardId,
      rating: Rating.Easy,
    });

    const exited = finishSession(view!.session.id);
    expect(exited.status).toBe("exited");
    expect(exited.reviewedCount).toBe(1);
    expect(getDb().select().from(reviewLogs).all()).toHaveLength(1);

    expect(() =>
      answerSession({
        sessionId: view!.session.id,
        cardId: view!.card!.flashcardId,
        rating: Rating.Good,
      }),
    ).toThrow(ValidationError);
  });

  it("persists scheduling state and history across a restart", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "new" });
    const cardId = view!.card!.flashcardId;
    const result = answerSession({
      sessionId: view!.session.id,
      cardId,
      rating: Rating.Good,
    });

    const before = getDb().select().from(flashcards).where(eq(flashcards.id, cardId)).all()[0];
    const filePath = testDb.filePath;

    reopenDatabase(filePath);

    const after = getDb().select().from(flashcards).where(eq(flashcards.id, cardId)).all()[0];
    expect(after.state).toBe(before.state);
    expect(after.dueAt.getTime()).toBe(before.dueAt.getTime());
    expect(after.reps).toBe(1);
    expect(getDb().select().from(reviewLogs).all()).toHaveLength(1);
    expect(getSession(view!.session.id).session.position).toBe(1);
    // A one-card session is finished as soon as its only card is answered.
    expect(result.completed).toBe(true);
  });

  it("advances the queue so an answered card cannot be answered twice", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    const view = await createSession({ source: "new" });
    const first = view!.card!;

    const afterFirst = answerSession({
      sessionId: view!.session.id,
      cardId: first.flashcardId,
      rating: Rating.Good,
    });
    expect(afterFirst.card?.flashcardId).not.toBe(first.flashcardId);

    expect(() =>
      answerSession({
        sessionId: view!.session.id,
        cardId: first.flashcardId,
        rating: Rating.Good,
      }),
    ).toThrow(/already answered/);
  });
});

describe("review statistics", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("reports zero for a new user", async () => {
    const stats = getReviewStats();
    expect(stats.totalVocabulary).toBe(0);
    expect(stats.totalScheduled).toBe(0);
    expect(stats.dueToday).toBe(0);
    expect(stats.overdue).toBe(0);
    expect(stats.newCards).toBe(0);
    expect(stats.reviewedToday).toBe(0);

    const history = getReviewHistory();
    expect(history.totalReviews).toBe(0);
    expect(history.retentionRate).toBeNull();
    expect(history.streakDays).toBe(0);
  });

  it("computes due, overdue, new and reviewed counts from real rows", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    await saveWord("schön");

    let stats = getReviewStats();
    expect(stats.totalVocabulary).toBe(3);
    expect(stats.totalScheduled).toBe(3);
    expect(stats.newCards).toBe(3);
    expect(stats.dueToday).toBe(3);
    expect(stats.overdue).toBe(0);

    const cards = getDb().select().from(flashcards).all();
    getDb()
      .update(flashcards)
      .set({ dueAt: new Date(Date.now() - 2 * DAY), lastReviewAt: new Date(Date.now() - 3 * DAY) })
      .where(eq(flashcards.id, cards[0].id))
      .run();

    stats = getReviewStats();
    expect(stats.overdue).toBe(1);
    expect(stats.newCards).toBe(2);

    answerSession({
      sessionId: (await createSession({ source: "new" }))!.session.id,
      cardId: (await createSession({ source: "new" }))!.card!.flashcardId,
      rating: Rating.Good,
    });

    stats = getReviewStats();
    expect(stats.reviewedToday).toBeGreaterThanOrEqual(1);
    expect(stats.newCards).toBeLessThan(3);
  });

  it("defines retention as (Hard + Good + Easy) ÷ total reviews", async () => {
    await saveWord("Haus");
    await saveWord("gehen");
    await saveWord("schön");

    const first = await createSession({ source: "new" });
    answerSession({
      sessionId: first!.session.id,
      cardId: first!.card!.flashcardId,
      rating: Rating.Again,
    });
    const second = await createSession({ source: "new" });
    answerSession({
      sessionId: second!.session.id,
      cardId: second!.card!.flashcardId,
      rating: Rating.Good,
    });
    const third = await createSession({ source: "new" });
    answerSession({
      sessionId: third!.session.id,
      cardId: third!.card!.flashcardId,
      rating: Rating.Good,
    });

    const history = getReviewHistory();
    expect(history.totalReviews).toBe(3);
    expect(history.againCount).toBe(1);
    expect(history.retentionRate).toBeCloseTo(2 / 3, 5);
    expect(history.reviewsToday).toBe(3);
    expect(history.streakDays).toBe(1);
    expect(history.ratingCounts[String(Rating.Good)]).toBe(2);
  });

  it("never fabricates history", async () => {
    const logs = getDb().select().from(reviewLogs).all();
    expect(logs).toHaveLength(0);
    const history = getReviewHistory();
    expect(history.daily.every((row) => row.count === 0)).toBe(true);
  });
});

describe("migration safety for reviews", () => {
  let testDb: TestDatabase;

  beforeEach(async () => {
    testDb = createTestDatabase();
    await importDictionary({ source: KAIKKI_DE, filePath: SAMPLE });
  });
  afterEach(() => testDb.cleanup());

  it("applies every migration without touching existing data", async () => {
    expect(getSchemaVersion()).toBe(migrations.length);

    await saveWord("Haus", { favorite: true, status: "difficult", notes: "bestand" });
    const list = await vocabularyListsRepo.create({ name: "Keep me" });
    await vocabularyListsRepo.addWord({
      listId: list.id,
      entryId: entryIdFor("Haus"),
      german: "Haus",
    });

    const wordBefore = getDb().select().from(vocabulary).all()[0];
    reopenDatabase(testDb.filePath);

    expect(getSchemaVersion()).toBe(migrations.length);
    const wordAfter = getDb().select().from(vocabulary).all()[0];
    expect(wordAfter.id).toBe(wordBefore.id);
    expect(wordAfter.favorite).toBe(true);
    expect(wordAfter.learningStatus).toBe("difficult");
    expect(wordAfter.notes).toBe("bestand");
    expect(await vocabularyListsRepo.list()).toHaveLength(1);
    expect(getDictionaryEntry(entryIdFor("Haus"))).not.toBeNull();
  });

  it("adds the review tables, unique card constraint and indexes", () => {
    const tables = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='table'`,
    ) as Array<{ name: string }>;
    const names = tables.map((row) => row.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "srs_config",
        "flashcards",
        "review_sessions",
        "review_logs",
      ]),
    );

    const indexes = getDb().all(
      sql`SELECT name FROM sqlite_master WHERE type='index'`,
    ) as Array<{ name: string }>;
    const indexNames = indexes.map((row) => row.name);
    expect(indexNames).toEqual(
      expect.arrayContaining(["idx_flashcards_due", "idx_review_logs_at"]),
    );

    const columns = getDb().all(sql`PRAGMA table_info(flashcards)`) as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toEqual(
      expect.arrayContaining(["vocabulary_id", "due_at", "stability", "algorithm"]),
    );
  });

  it("preserves review history when the schedule is updated again", async () => {
    await saveWord("Haus");
    const view = await createSession({ source: "new" });
    const cardId = view!.card!.flashcardId;

    answerSession({ sessionId: view!.session.id, cardId, rating: Rating.Good });
    const historyAfterFirst = getDb().select().from(reviewLogs).all();
    expect(historyAfterFirst).toHaveLength(1);

    // A later review must append, never rewrite the earlier log row.
    getDb()
      .update(flashcards)
      .set({ dueAt: new Date(Date.now() - DAY), lastReviewAt: new Date() })
      .where(eq(flashcards.id, cardId))
      .run();

    const second = await createSession({ source: "due" });
    answerSession({
      sessionId: second!.session.id,
      cardId: second!.card!.flashcardId,
      rating: Rating.Hard,
    });

    const all = getDb().select().from(reviewLogs).all();
    expect(all).toHaveLength(2);
    expect(new Set(all.map((row) => row.rating))).toEqual(
      new Set([Rating.Good, Rating.Hard]),
    );
    expect(all.every((row) => row.nextDueAt instanceof Date)).toBe(true);
  });

  it("leaves the dictionary and vocabulary tables untouched", async () => {
    await saveWord("Haus");
    const rows = getDb().all(sql`SELECT count(*) AS n FROM dictionary_entries`) as Array<{
      n: number | string;
    }>;
    const dictionaryCount = Number(rows[0].n);
    expect(dictionaryCount).toBeGreaterThan(0);

    const sessions = getDb().select().from(reviewSessions).all();
    expect(sessions).toHaveLength(0);
  });
});
