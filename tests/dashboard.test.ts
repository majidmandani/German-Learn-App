import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getDashboardData } from "@/data/dashboardRepo";
import { activityRepo } from "@/data/repositories/activityRepo";
import { exerciseRepo } from "@/data/repositories/exerciseRepo";
import { progressRepo } from "@/data/repositories/progressRepo";
import { SETTINGS_KEYS, settingsRepo } from "@/data/repositories/settingsRepo";
import { vocabularyRepo } from "@/data/repositories/vocabularyRepo";
import { createTestDatabase, type TestDatabase } from "./helpers/testDb";

describe("dashboard statistics", () => {
  let testDb: TestDatabase;

  beforeEach(() => {
    testDb = createTestDatabase();
  });

  afterEach(() => testDb.cleanup());

  it("reports zeros and an empty feed on a brand-new database", async () => {
    const data = await getDashboardData();

    expect(data.stats.vocabulary.value).toBe(0);
    expect(data.stats.streak.value).toBe(0);
    expect(data.stats.exercises.value).toBe(0);
    expect(data.stats.studyTime.value).toBe(0);
    expect(data.level).toBeNull();
    expect(data.continueItems).toEqual([]);
    expect(data.activity).toEqual([]);
    expect(data.summary).toMatch(/No learning activity recorded yet/);
  });

  it("never returns fabricated values", async () => {
    const data = await getDashboardData();

    // Nothing may be non-zero without a corresponding row in the database.
    expect(data.stats.vocabulary.value).toBe(0);
    expect(data.stats.exercises.value).toBe(0);
    expect(data.stats.studyTime.value).toBe(0);
    expect(data.activity).toHaveLength(0);
  });

  it("counts vocabulary and exercises from their tables", async () => {
    await vocabularyRepo.create({
      german: "Haus",
      meanings: [{ english: "house" }],
    });
    await vocabularyRepo.create({
      german: "Katze",
      meanings: [{ english: "cat" }],
    });
    await exerciseRepo.create({
      exerciseType: "writing",
      module: "writing-listening",
      evaluation: "correct",
      score: 1,
    });

    const data = await getDashboardData();
    expect(data.stats.vocabulary.value).toBe(2);
    expect(data.stats.exercises.value).toBe(1);
  });

  it("reads the proficiency level from settings", async () => {
    expect((await getDashboardData()).level).toBeNull();
    await settingsRepo.set(SETTINGS_KEYS.learningLevel, "B1");
    expect((await getDashboardData()).level).toBe("B1");
  });

  it("sums recorded study time into minutes", async () => {
    await progressRepo.upsert({
      module: "grammar",
      activityType: "lesson",
      subjectId: "topic-1",
      timeSpentSeconds: 120,
    });

    const data = await getDashboardData();
    expect(data.stats.studyTime.value).toBe(2);
  });

  it("derives a streak from consecutive activity days", async () => {
    expect((await getDashboardData()).stats.streak.value).toBe(0);

    await activityRepo.add({
      module: "dictionary",
      activityType: "vocabulary",
      title: "Reviewed Haus",
      occurredAt: new Date(),
    });

    const data = await getDashboardData();
    expect(data.stats.streak.value).toBe(1);
    expect(data.summary).toMatch(/1-day streak/);
    expect(data.summary).toMatch(/1 learning event recorded/);
  });

  it("maps activity rows into the recent-activity feed", async () => {
    await activityRepo.add({
      module: "grammar",
      activityType: "lesson",
      title: "Dative case",
      detail: "Kapitel 3",
    });

    const data = await getDashboardData();
    expect(data.activity).toHaveLength(1);
    expect(data.activity[0].title).toBe("Dative case");
    expect(data.activity[0].kind).toBe("grammar");
    expect(data.activity[0].detail).toBe("Kapitel 3");
    expect(Number.isNaN(Date.parse(data.activity[0].occurredAt))).toBe(false);
  });

  it("keeps continue-learning empty until resumable state exists", async () => {
    await activityRepo.add({
      module: "textbooks",
      activityType: "textbook",
      title: "Opened Netzwerk A1",
    });

    const data = await getDashboardData();
    expect(data.continueItems).toEqual([]);
    expect(data.activity).toHaveLength(1);
  });

  it("survives a restart with identical statistics", async () => {
    await vocabularyRepo.create({ german: "Buch", meanings: [{ english: "book" }] });
    const before = await getDashboardData();

    const { reopenDatabase } = await import("./helpers/testDb");
    reopenDatabase(testDb.filePath);

    const after = await getDashboardData();
    expect(after.stats.vocabulary.value).toBe(before.stats.vocabulary.value);
    expect(after.activity).toEqual(before.activity);
  });
});
