"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Search, X } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  IconButton,
  Input,
  PageContainer,
  PageHeader,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import type {
  GrammarCategoryView,
  GrammarLevelView,
  GrammarProgressStatus,
  GrammarStats,
  GrammarTopicSummary,
} from "@/grammar/grammarTypes";

function StatsStrip({ stats }: { stats: GrammarStats | null }) {
  if (!stats) return null;
  const tiles: Array<{ label: string; value: string; tone?: string }> = [
    { label: "Exercises completed", value: String(stats.exercisesCompleted) },
    {
      label: "Accuracy",
      value: stats.accuracy === null ? "—" : `${Math.round(stats.accuracy * 100)}%`,
      tone: stats.accuracy !== null && stats.accuracy < 0.6 ? "text-warning" : undefined,
    },
    { label: "Not started", value: String(stats.topicsNotStarted) },
    { label: "In progress", value: String(stats.topicsInProgress) },
    {
      label: "Mastered",
      value: String(stats.topicsMastered),
      tone: "text-success",
    },
    {
      label: "Needs review",
      value: String(stats.topicsNeedingReview),
      tone: stats.topicsNeedingReview > 0 ? "text-warning" : undefined,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          className="rounded-lg border border-line bg-panel px-3 py-2.5"
        >
          <p className={cn("text-title tabular-nums text-ink", tile.tone)}>{tile.value}</p>
          <p className="mt-0.5 text-[0.6875rem] leading-4 text-ink-muted">{tile.label}</p>
        </div>
      ))}
    </div>
  );
}
import { GrammarLesson } from "./GrammarLesson";

interface GrammarListResponse {
  levels: GrammarLevelView[];
  categories: GrammarCategoryView[];
  topics: GrammarTopicSummary[];
  search: string | null;
  activeLevel: string | null;
  activeCategory: string | null;
}

const PROGRESS_LABEL: Record<GrammarProgressStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  completed: "Completed",
};

const PROGRESS_TONE: Record<GrammarProgressStatus, "neutral" | "accent" | "success"> = {
  not_started: "neutral",
  in_progress: "accent",
  completed: "success",
};

function TopicRow({
  topic,
  onOpen,
}: {
  topic: GrammarTopicSummary;
  onOpen: (slug: string) => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(topic.slug)}
        className={cn(
          "flex w-full flex-col gap-1.5 rounded-lg border border-line bg-panel px-4 py-3 text-left",
          "transition-colors duration-[var(--duration-fast)] hover:border-accent/45 hover:bg-surface-hover/35",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        )}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-heading text-ink">{topic.name}</span>
          <Badge tone="info">{topic.levelCode}</Badge>
          <Badge tone="neutral">{topic.categoryName}</Badge>
          <Badge tone={PROGRESS_TONE[topic.progress]}>{PROGRESS_LABEL[topic.progress]}</Badge>
          {topic.contentStatus === "structure_only" ? (
            <Badge tone="warning">Explanation unavailable</Badge>
          ) : null}
        </span>

        {topic.germanTerms.length > 0 ? (
          <span className="text-meta text-accent-secondary">
            {topic.germanTerms.join(" · ")}
          </span>
        ) : null}

        {topic.shortDescription ? (
          <span className="text-meta leading-5 text-ink-muted">{topic.shortDescription}</span>
        ) : null}
      </button>
    </li>
  );
}

/**
 * Grammar & Sentence Structure module: CEFR navigation, categories, search
 * and the lesson view. All content comes from the Task 11 grammar database.
 */
export function GrammarPage() {
  const [levels, setLevels] = useState<GrammarLevelView[]>([]);
  const [categories, setCategories] = useState<GrammarCategoryView[]>([]);
  const [topics, setTopics] = useState<GrammarTopicSummary[]>([]);
  const [level, setLevel] = useState("A1");
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stats, setStats] = useState<GrammarStats | null>(null);

  const searching = debouncedQuery.trim().length > 0;

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  // Deep link from a sentence pattern: /grammar?topic=<slug>
  useEffect(() => {
    const topic = new URLSearchParams(window.location.search).get("topic");
    if (topic) {
      setSelectedSlug(topic);
      window.scrollTo({ top: 0 });
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      // Search runs across the whole curriculum; browsing is level-scoped.
      if (!searching) {
        if (level) params.set("level", level);
        if (category) params.set("category", category);
      }
      if (searching) params.set("q", debouncedQuery.trim());

      const [response, statsResponse] = await Promise.all([
        fetch(`/api/grammar?${params.toString()}`),
        fetch("/api/grammar/exercises"),
      ]);
      if (!response.ok) throw new Error("grammar failed");
      const data = (await response.json()) as GrammarListResponse;
      setLevels(data.levels);
      setCategories(data.categories);
      setTopics(data.topics);

      if (statsResponse.ok) {
        const statsData = (await statsResponse.json()) as { stats: GrammarStats };
        setStats(statsData.stats);
      }
    } catch {
      setError("Grammar content could not be loaded. Please try again.");
      setTopics([]);
    } finally {
      setLoading(false);
    }
  }, [level, category, debouncedQuery, searching]);

  useEffect(() => {
    void load();
  }, [load]);

  const activeLevel = useMemo(
    () => levels.find((item) => item.code === level) ?? null,
    [levels, level],
  );

  if (selectedSlug) {
    return (
      <PageContainer className="flex flex-col gap-6">
        <PageHeader
          title="Grammar"
          description="German grammar explained in English, with German examples."
          meta={<Badge tone="neutral">Module 5</Badge>}
        />
        <GrammarLesson
          slug={selectedSlug}
          onBack={() => setSelectedSlug(null)}
          onOpenTopic={(slug) => {
            setSelectedSlug(slug);
            window.scrollTo({ top: 0 });
          }}
          onProgressChanged={() => void load()}
        />
      </PageContainer>
    );
  }

  return (
    <PageContainer className="flex flex-col gap-6">
      <PageHeader
        title="Grammar"
        description="Browse German grammar from A1 to C2 by level and category, or search for a rule you already know by its German or English name."
        meta={<Badge tone="neutral">Module 5</Badge>}
      />

      <StatsStrip stats={stats} />

      <div className="flex flex-col gap-4">
        <div className="relative max-w-xl">
          <Input
            aria-label="Search grammar topics"
            placeholder="Search — e.g. Dative, Akkusativ, Wechselpräpositionen, word order"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            iconLeft={<Search className="size-4" strokeWidth={1.9} />}
            trailing={
              query ? (
                <IconButton
                  icon={<X className="size-4" strokeWidth={2} />}
                  label="Clear search"
                  size="sm"
                  onClick={() => setQuery("")}
                />
              ) : undefined
            }
          />
        </div>

        {error ? (
          <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
            {error}
          </Callout>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[248px_minmax(0,1fr)]">
          {/* ------------------------------------------------- level & category */}
          <aside className="flex flex-col gap-5">
            <nav className="flex flex-col gap-1" aria-label="CEFR levels">
              <p className="px-2.5 pb-1 text-label text-ink-muted uppercase">Level</p>
              {levels.map((item) => (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => {
                    setLevel(item.code);
                    setCategory(null);
                  }}
                  aria-current={level === item.code && !searching ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                    level === item.code && !searching
                      ? "bg-surface-hover font-medium text-ink"
                      : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <span className="font-medium">{item.code}</span>
                    <span className="text-meta text-ink-muted">{item.title}</span>
                  </span>
                  <span className="shrink-0 text-meta tabular-nums text-ink-muted">
                    {item.completedCount}/{item.topicCount}
                  </span>
                </button>
              ))}
            </nav>

            <div className="flex flex-col gap-1 border-t border-line pt-4">
              <p className="px-2.5 pb-1 text-label text-ink-muted uppercase">Categories</p>
              <button
                type="button"
                onClick={() => setCategory(null)}
                aria-current={!category ? "page" : undefined}
                className={cn(
                  "rounded-md px-2.5 py-2 text-left text-body transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                  !category
                    ? "bg-surface-hover font-medium text-ink"
                    : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
                )}
              >
                All categories
              </button>
              {categories.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(category === item.id ? null : item.id)}
                  aria-current={category === item.id ? "page" : undefined}
                  className={cn(
                    "flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                    category === item.id
                      ? "bg-surface-hover font-medium text-ink"
                      : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
                  )}
                >
                  <span className="truncate">{item.name}</span>
                  <span className="shrink-0 text-meta tabular-nums text-ink-muted">
                    {item.completedCount}/{item.topicCount}
                  </span>
                </button>
              ))}
            </div>

            {activeLevel && !searching ? (
              <div className="rounded-lg border border-line bg-panel p-3">
                <p className="text-label text-ink-muted uppercase">
                  {activeLevel.code} · {activeLevel.title}
                </p>
                <p className="mt-1 text-meta leading-5 text-ink-muted">
                  {activeLevel.description}
                </p>
                <p className="mt-2 text-meta text-ink-soft">
                  {activeLevel.topicCount} topics · {activeLevel.completedCount} completed
                </p>
              </div>
            ) : null}
          </aside>

          {/* ------------------------------------------------------- topic list */}
          <section className="flex min-w-0 flex-col gap-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-title text-ink">
                {searching ? `Results for “${debouncedQuery.trim()}”` : (activeLevel?.code ?? "Topics")}
              </h2>
              <p className="text-meta tabular-nums text-ink-muted">
                {loading ? "Loading…" : `${topics.length} topic${topics.length === 1 ? "" : "s"}`}
              </p>
            </div>

            {loading ? (
              <div className="flex items-center gap-3 py-8 text-meta text-ink-muted">
                <Spinner size="sm" />
                Loading topics…
              </div>
            ) : topics.length === 0 ? (
              <EmptyState
                icon={<Search className="size-5" strokeWidth={1.8} />}
                title={searching ? "No topics match your search" : "No topics in this selection"}
                description={
                  searching
                    ? "Try a different German or English term, or clear the search to browse by level."
                    : "Choose another level or clear the category filter."
                }
                action={
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setQuery("");
                      setCategory(null);
                    }}
                  >
                    Clear filters
                  </Button>
                }
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {topics.map((topic) => (
                  <TopicRow
                    key={topic.slug}
                    topic={topic}
                    onOpen={(slug) => {
                      setSelectedSlug(slug);
                      window.scrollTo({ top: 0 });
                    }}
                  />
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </PageContainer>
  );
}

export { ArrowLeft };
