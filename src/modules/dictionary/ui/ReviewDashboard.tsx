"use client";

import { useCallback, useEffect, useState } from "react";
import { Play, RefreshCw } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Select,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import { RATING_LABELS } from "@/core/srs/fsrs";
import type {
  ReviewHistory,
  ReviewSource,
  ReviewStats,
  SessionView,
  SrsConfigView,
} from "./reviewTypes";
import { ReviewSession } from "./ReviewSession";

const SOURCES: Array<{ value: Exclude<ReviewSource, "entry">; label: string; hint: string }> = [
  { value: "due", label: "Due now", hint: "Everything scheduled for today or earlier" },
  { value: "overdue", label: "Overdue", hint: "Scheduled before today and not yet reviewed" },
  { value: "all", label: "All vocabulary", hint: "Every saved word that is due" },
  { value: "favorites", label: "Favourites", hint: "Starred words that are due" },
  { value: "difficult", label: "Difficult", hint: "Words marked difficult that are due" },
  { value: "new", label: "New words", hint: "Saved words never reviewed" },
  { value: "list", label: "A list", hint: "Words from one of your lists" },
];

function StatTile({
  label,
  value,
  hint,
  tone = "neutral",
}: {
  label: string;
  value: string | number;
  hint: string;
  tone?: "neutral" | "accent" | "warning" | "error" | "success";
}) {
  return (
    <Card padding="md" className="flex h-full flex-col gap-2">
      <span className="text-label text-ink-soft uppercase">{label}</span>
      <span
        className={cn(
          "text-title tabular-nums",
          tone === "warning" && value !== 0 ? "text-warning" : "text-ink",
          tone === "error" && value !== 0 ? "text-error" : undefined,
          tone === "accent" ? "text-accent" : undefined,
        )}
      >
        {value}
      </span>
      <span className="text-meta leading-5 text-ink-muted">{hint}</span>
    </Card>
  );
}

function BarChart({
  data,
  label,
  emptyLabel,
}: {
  data: Array<{ date: string; count: number }>;
  label: string;
  emptyLabel: string;
}) {
  const max = Math.max(1, ...data.map((row) => row.count));
  const hasData = data.some((row) => row.count > 0);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-ink-muted uppercase">{label}</p>
      {!hasData ? (
        <p className="text-meta text-ink-muted">{emptyLabel}</p>
      ) : (
        <div className="flex h-20 items-end gap-1">
          {data.map((row) => (
            <div key={row.date} className="group flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="text-[0.625rem] tabular-nums text-ink-muted opacity-0 group-hover:opacity-100">
                {row.count}
              </span>
              <span
                title={`${row.date}: ${row.count}`}
                className={cn(
                  "w-full rounded-t-sm bg-accent/70 transition-colors",
                  row.count === 0 && "bg-line",
                )}
                style={{ height: `${Math.max(2, (row.count / max) * 56)}px` }}
              />
              <span className="text-[0.5625rem] text-ink-muted">
                {row.date.slice(5)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Review overview: real due/new/overdue counts, review history, FSRS config
 * and the entry point for starting a session.
 */
export function ReviewDashboard({
  entryId,
  onEntryConsumed,
}: {
  entryId: string | null;
  onEntryConsumed: () => void;
}) {
  const [stats, setStats] = useState<ReviewStats | null>(null);
  const [history, setHistory] = useState<ReviewHistory | null>(null);
  const [config, setConfig] = useState<SrsConfigView | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [source, setSource] = useState<Exclude<ReviewSource, "entry">>("due");
  const [listId, setListId] = useState("");
  const [lists, setLists] = useState<Array<{ id: string; name: string; wordCount: number }>>([]);
  const [starting, setStarting] = useState(false);
  const [nothingDue, setNothingDue] = useState<string | null>(null);
  const [session, setSession] = useState<SessionView | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [statsRes, listsRes] = await Promise.all([
        fetch("/api/review"),
        fetch("/api/vocabulary/lists"),
      ]);
      if (!statsRes.ok) throw new Error("stats failed");
      const data = (await statsRes.json()) as {
        stats: ReviewStats;
        history: ReviewHistory;
        config: SrsConfigView;
      };
      setStats(data.stats);
      setHistory(data.history);
      setConfig(data.config);

      if (listsRes.ok) {
        const listData = (await listsRes.json()) as {
          lists: Array<{ id: string; name: string; wordCount: number }>;
        };
        setLists(listData.lists);
      }
    } catch {
      setError("Review statistics could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const start = useCallback(
    async (chosenSource: ReviewSource, chosenListId?: string) => {
      setStarting(true);
      setNothingDue(null);
      try {
        const response = await fetch("/api/review/sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: chosenSource,
            listId: chosenListId ?? (source === "list" ? listId : null),
          }),
        });
        if (!response.ok) throw new Error("start failed");
        const data = (await response.json()) as { session: SessionView | null };
        if (!data.session) {
          setNothingDue(
            "Nothing is due from this source right now. Try another source, or come back later.",
          );
          return;
        }
        setSession(data.session);
      } catch {
        setNothingDue("The session could not be started. Please try again.");
      } finally {
        setStarting(false);
      }
    },
    [source, listId],
  );

  // "Review this word" from the dictionary entry page.
  useEffect(() => {
    if (!entryId) return;
    void (async () => {
      await start("entry", undefined);
      onEntryConsumed();
    })();
    // `start` changes with source/listId; only react to a new entry request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entryId]);

  if (session) {
    return (
      <ReviewSession
        initial={session}
        onExit={() => {
          setSession(null);
          void load();
        }}
      />
    );
  }

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-8 text-meta text-ink-muted">
        <Spinner size="sm" />
        Loading review data…
      </div>
    );
  }

  const noVocabulary = (stats?.totalVocabulary ?? 0) === 0;

  return (
    <div className="flex flex-col gap-6">
      {error ? (
        <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      {noVocabulary ? (
        <EmptyState
          title="No saved vocabulary yet"
          description="Open a dictionary entry and choose Add to vocabulary or Favourite. Words you save become flashcards and can then be reviewed here."
        />
      ) : (
        <>
          {/* ------------------------------------------------ start a session */}
          <Card padding="md" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="text-title text-ink">Start a review</h2>
                <p className="mt-1 text-meta text-ink-muted">
                  FSRS schedules each card from your own ratings — nothing is guessed.
                </p>
              </div>
              <Button
                onClick={() => void start(source)}
                loading={starting}
                disabled={source === "list" && !listId}
                iconLeft={<Play className="size-4" strokeWidth={2} />}
              >
                Start review
              </Button>
            </div>

            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {SOURCES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSource(option.value)}
                  aria-pressed={source === option.value}
                  className={cn(
                    "flex flex-col items-start gap-1 rounded-lg border px-3 py-2.5 text-left transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    source === option.value
                      ? "border-accent/55 bg-accent/10"
                      : "border-line bg-surface hover:bg-surface-hover/60",
                  )}
                >
                  <span
                    className={cn(
                      "text-button",
                      source === option.value ? "text-accent" : "text-ink",
                    )}
                  >
                    {option.label}
                  </span>
                  <span className="text-[0.6875rem] leading-4 text-ink-muted">
                    {option.hint}
                  </span>
                </button>
              ))}
            </div>

            {source === "list" ? (
              <div className="max-w-sm">
                <Select
                  label="List"
                  value={listId}
                  onChange={(event) => setListId(event.target.value)}
                  placeholder={lists.length === 0 ? "No lists created yet" : "Choose a list"}
                  options={lists.map((list) => ({
                    value: list.id,
                    label: `${list.name} (${list.wordCount})`,
                  }))}
                />
              </div>
            ) : null}

            {nothingDue ? (
              <Callout tone="info" title="Nothing to review">
                {nothingDue}
              </Callout>
            ) : null}
          </Card>

          {/* ------------------------------------------------------ statistics */}
          <section className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-title text-ink">Review overview</h2>
              <Button
                variant="text"
                size="sm"
                onClick={() => void load()}
                iconLeft={<RefreshCw className="size-4" strokeWidth={2} />}
              >
                Refresh
              </Button>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
              <StatTile
                label="Due today"
                value={stats?.dueToday ?? 0}
                hint="Scheduled for today or earlier"
                tone="accent"
              />
              <StatTile
                label="Overdue"
                value={stats?.overdue ?? 0}
                hint="Past due and still unreviewed"
                tone={stats && stats.overdue > 0 ? "warning" : "neutral"}
              />
              <StatTile
                label="New cards"
                value={stats?.newCards ?? 0}
                hint="Saved words never reviewed"
              />
              <StatTile
                label="Reviewed today"
                value={stats?.reviewedToday ?? 0}
                hint="Ratings submitted today"
              />
              <StatTile
                label="Scheduled"
                value={stats?.totalScheduled ?? 0}
                hint={`of ${stats?.totalVocabulary ?? 0} saved words`}
              />
            </div>

            <div className="grid gap-4 lg:grid-cols-3">
              <Card padding="md" className="flex flex-col gap-3">
                <p className="text-label text-ink-muted uppercase">This session so far</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <p className="text-title tabular-nums text-ink">
                      {history?.streakDays ?? 0}
                    </p>
                    <p className="text-meta text-ink-muted">Day streak</p>
                  </div>
                  <div>
                    <p className="text-title tabular-nums text-ink">
                      {history?.retentionRate === null || history === null
                        ? "—"
                        : `${Math.round(history.retentionRate * 100)}%`}
                    </p>
                    <p className="text-meta text-ink-muted">Retention</p>
                  </div>
                  <div>
                    <p className="text-title tabular-nums text-ink">
                      {history?.totalReviews ?? 0}
                    </p>
                    <p className="text-meta text-ink-muted">Total reviews</p>
                  </div>
                  <div>
                    <p className="text-title tabular-nums text-ink">
                      {history?.againCount ?? 0}
                    </p>
                    <p className="text-meta text-ink-muted">Rated Again</p>
                  </div>
                </div>
                <p className="text-[0.6875rem] leading-4 text-ink-muted">
                  Retention = reviews rated Hard, Good or Easy ÷ all reviews.
                  {history && history.totalReviews === 0
                    ? " No reviews recorded yet."
                    : ""}
                </p>
              </Card>

              <Card padding="md" className="flex flex-col gap-3">
                <BarChart
                  label="Reviews per day (last 14 days)"
                  data={history?.daily ?? []}
                  emptyLabel="No reviews in the last 14 days."
                />
              </Card>

              <Card padding="md" className="flex flex-col gap-3">
                <BarChart
                  label="Cards due (next 7 days)"
                  data={stats?.dueByDay ?? []}
                  emptyLabel="Nothing scheduled in the next 7 days."
                />
              </Card>
            </div>

            {config ? (
              <p className="text-[0.6875rem] text-ink-muted">
                Scheduler: {config.algorithm} · version {config.version} · request retention{" "}
                {String((config.params as Record<string, unknown>).request_retention ?? "—")} ·
                maximum interval{" "}
                {String((config.params as Record<string, unknown>).maximum_interval ?? "—")} days.
                Ratings:{" "}
                {([1, 2, 3, 4] as const)
                  .map((rating) => RATING_LABELS[rating])
                  .join(" · ")}
              </p>
            ) : null}
          </section>
        </>
      )}
    </div>
  );
}
