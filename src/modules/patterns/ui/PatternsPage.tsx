"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Play, Search, X } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  IconButton,
  Input,
  PageContainer,
  PageHeader,
  Section,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import {
  EXERCISE_DIFFICULTY,
  PATTERN_EXERCISE_LABELS,
  type PatternExercise,
  type PatternMasteryStatus,
} from "@/patterns/exercises";

interface CategoryView {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  defaultCefr: string | null;
  patternCount: number;
  completedCount: number;
}

interface PatternListItem {
  id: string;
  title: string;
  germanTemplate: string;
  englishExplanation: string | null;
  cefrLevel: string | null;
  categorySlug: string;
  categoryName: string;
  register: string | null;
  exampleCount: number;
  status: PatternMasteryStatus;
  accuracy: number;
}

interface PatternStats {
  patterns: number;
  practiced: number;
  mastered: number;
  needingReview: number;
  attempts: number;
  accuracy: number | null;
}

interface Slot {
  name: string;
  description: string;
  optional: boolean;
}

interface PatternDetail {
  pattern: {
    id: string;
    title: string;
    purpose: string;
    contextOfUse: string | null;
    germanTemplate: string;
    englishExplanation: string | null;
    register: string | null;
    slots: Slot[];
    cefrLevel: string | null;
    levelSource: string;
    verification: string;
    audioAvailable: boolean;
    categoryName: string;
    categorySlug: string;
    sourceName: string | null;
    sourceLicense: string | null;
    sourceAttribution: string | null;
  };
  examples: Array<{ german: string; english: string | null; position: number }>;
  grammarTopics: Array<{ slug: string; name: string; levelCode: string }>;
  related: Array<{ id: string; title: string; cefrLevel: string | null }>;
  mastery: {
    attempts: number;
    correct: number;
    incorrect: number;
    repeatedMistakes: number;
    accuracy: number;
    status: PatternMasteryStatus;
    practicedAt: string | null;
  } | null;
  exercises: PatternExercise[];
}

interface PracticeResult {
  evaluation: "correct" | "incorrect" | "uncertain";
  kind: string;
  message: string;
  missing: string[];
  extra: string[];
  modelAnswer: string;
  repeatedMistake: boolean;
  mastery: PatternMasteryView;
}

interface PatternMasteryView {
  attempts: number;
  correct: number;
  incorrect: number;
  repeatedMistakes: number;
  accuracy: number;
  status: PatternMasteryStatus;
  exercisesTotal: number;
}

const LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"];
const STATUS_LABEL: Record<PatternMasteryStatus, string> = {
  not_started: "Not started",
  learning: "In progress",
  review: "Needs review",
  mastered: "Mastered",
};
const STATUS_TONE: Record<PatternMasteryStatus, "neutral" | "accent" | "warning" | "success"> = {
  not_started: "neutral",
  learning: "accent",
  review: "warning",
  mastered: "success",
};

/** Highlights the variable slots of a German template. */
function TemplateLine({ template }: { template: string }) {
  const parts = template.split(/(_{3,})/g);
  return (
    <p lang="de" className="text-vocab leading-8 text-ink">
      {parts.map((part, index) =>
        /^_{3,}$/.test(part) ? (
          <span
            key={index}
            className="mx-0.5 inline-block min-w-20 rounded-md border border-dashed border-accent/70 bg-accent/10 px-2 py-0.5 align-middle text-meta text-accent"
          >
            slot
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </p>
  );
}

/* ------------------------------------------------------------- practice */

function PracticeRunner({
  detail,
  onClose,
  onProgress,
}: {
  detail: PatternDetail;
  onClose: () => void;
  onProgress: () => void;
}) {
  // Guided → independent: sorted by the published difficulty order.
  const exercises = useMemo(
    () => [...detail.exercises].sort((a, b) => a.difficulty - b.difficulty),
    [detail.exercises],
  );
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [correctCount, setCorrectCount] = useState(0);
  const [done, setDone] = useState(false);

  const exercise = exercises[index];

  const submit = async () => {
    if (!exercise || submitting) return;
    const payload =
      exercise.exerciseType === "sentence_build" ? (selected ?? answer) : answer;
    if (!payload.trim()) {
      setError("Enter or arrange an answer first.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/patterns/practice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patternId: detail.pattern.id,
          exerciseId: exercise.id,
          answer: payload,
        }),
      });
      if (!response.ok) throw new Error("submit failed");
      const data = (await response.json()) as PracticeResult;
      setResult(data);
      if (data.evaluation === "correct") setCorrectCount((value) => value + 1);
      onProgress();
    } catch {
      setError("Your answer could not be saved.");
    } finally {
      setSubmitting(false);
    }
  };

  const next = () => {
    if (index + 1 >= exercises.length) {
      setDone(true);
      return;
    }
    setIndex((value) => value + 1);
    setAnswer("");
    setSelected(null);
    setResult(null);
    setError(null);
  };

  if (exercises.length === 0) {
    return (
      <EmptyState
        title="No practice exercises available"
        description="Exercises are derived from the pattern's own imported examples. This pattern has none yet, so nothing is shown rather than invented content."
        action={
          <Button variant="secondary" onClick={onClose}>
            Back to pattern
          </Button>
        }
      />
    );
  }

  if (done) {
    const accuracy = Math.round((correctCount / exercises.length) * 100);
    return (
      <Card padding="lg" className="flex flex-col gap-4">
        <div>
          <p className="text-label text-ink-muted uppercase">Practice complete</p>
          <h3 className="mt-2 text-title text-ink">
            {correctCount} of {exercises.length} correct · {accuracy}%
          </h3>
        </div>
        {detail.mastery ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
            <span className="text-label text-ink-muted uppercase">Pattern status</span>
            <Badge tone={STATUS_TONE[detail.mastery.status]}>
              {STATUS_LABEL[detail.mastery.status]}
            </Badge>
            <span className="text-meta text-ink-muted">
              {detail.mastery.correct}/{detail.mastery.attempts} correct ·{" "}
              {Math.round(detail.mastery.accuracy * 100)}% accuracy ·{" "}
              {detail.mastery.repeatedMistakes} repeated mistakes
            </span>
          </div>
        ) : null}
        <Button onClick={onClose}>Back to pattern</Button>
      </Card>
    );
  }

  if (!exercise) return null;

  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            Exercise {index + 1} of {exercises.length}
          </Badge>
          <Badge tone="info">{PATTERN_EXERCISE_LABELS[exercise.exerciseType]}</Badge>
          <Badge tone="neutral">Difficulty {exercise.difficulty}/5</Badge>
        </div>
        <Button variant="text" size="sm" onClick={onClose} iconLeft={<X className="size-4" />}>
          Close
        </Button>
      </div>

      {error ? (
        <Callout tone="error" title="Not saved" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      <p className="text-heading text-ink">{exercise.instruction}</p>
      {exercise.context ? (
        <p className="text-meta text-ink-muted">
          Situation: <span className="text-ink-soft">{exercise.context}</span>
        </p>
      ) : null}

      <div className="rounded-lg border border-line bg-surface px-4 py-3">
        <p lang={exercise.promptLanguage} className="text-body text-ink">
          {exercise.prompt}
        </p>
      </div>

      {!result ? (
        exercise.exerciseType === "sentence_build" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {(exercise.options ?? []).map((token, tokenIndex) => (
                <button
                  key={`${token}-${tokenIndex}`}
                  type="button"
                  disabled={selected === token}
                  onClick={() => setSelected(token)}
                  className={cn(
                    "rounded-md border border-line bg-surface px-2.5 py-1.5 text-body text-ink",
                    "transition-colors hover:bg-surface-hover disabled:opacity-40",
                    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                  )}
                >
                  <span lang="de">{token}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <p
                lang="de"
                className="min-h-8 flex-1 rounded-md border border-line-strong bg-canvas px-3 py-2 text-body text-ink"
              >
                {selected || <span className="text-ink-muted">Pick the words in order…</span>}
              </p>
              <Button variant="text" size="sm" onClick={() => setSelected(null)}>
                Clear
              </Button>
            </div>
          </div>
        ) : exercise.exerciseType === "slot_fill" ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {(exercise.options ?? []).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setAnswer(option)}
                  aria-pressed={answer === option}
                  className={cn(
                    "rounded-md border px-3 py-2 text-body transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    answer === option
                      ? "border-accent/60 bg-accent/10 text-ink"
                      : "border-line bg-surface text-ink-soft hover:bg-surface-hover/60",
                  )}
                >
                  <span lang="de">{option}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <textarea
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            rows={3}
            lang="de"
            placeholder="Write the German sentence…"
            className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        )
      ) : null}

      {result ? (
        <div
          className={cn(
            "rounded-lg border px-4 py-3",
            result.evaluation === "correct"
              ? "border-success/45 bg-success/10"
              : result.evaluation === "incorrect"
                ? "border-error/45 bg-error/10"
                : "border-warning/45 bg-warning/10",
          )}
        >
          <p
            className={cn(
              "text-button",
              result.evaluation === "correct"
                ? "text-success"
                : result.evaluation === "incorrect"
                  ? "text-error"
                  : "text-warning",
            )}
          >
            {result.evaluation === "correct"
              ? "Correct"
              : result.evaluation === "incorrect"
                ? "Needs another attempt"
                : "Not an exact match — check the source sentence"}
          </p>
          <p className="mt-1 text-meta text-ink-soft">{result.message}</p>
          {result.missing.length > 0 ? (
            <p className="mt-1 text-meta text-ink-muted">
              Missing: {result.missing.join(", ")}
            </p>
          ) : null}
          {result.extra.length > 0 ? (
            <p className="mt-1 text-meta text-ink-muted">
              Not in the source: {result.extra.join(", ")}
            </p>
          ) : null}
          <p className="mt-2 text-meta text-ink-muted">
            Source sentence:{" "}
            <span lang="de" className="text-ink">
              {result.modelAnswer}
            </span>
          </p>
          {result.repeatedMistake ? (
            <p className="mt-1 text-meta text-warning">
              You have missed this exercise before — it counts towards “needs review”.
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2 border-t border-line pt-4">
        {!result ? (
          <Button onClick={() => void submit()} loading={submitting}>
            Check answer
          </Button>
        ) : (
          <Button onClick={next} iconRight={<ArrowRight className="size-4" />}>
            {index + 1 >= exercises.length ? "Finish" : "Next exercise"}
          </Button>
        )}
      </div>
    </Card>
  );
}

/* --------------------------------------------------------------- detail */

function PatternDetailView({
  detail,
  onBack,
  onOpenPattern,
  onPractice,
}: {
  detail: PatternDetail;
  onBack: () => void;
  onOpenPattern: (id: string) => void;
  onPractice: () => void;
}) {
  const { pattern } = detail;
  const hasGrammar = detail.grammarTopics.length > 0;

  return (
    <article className="flex flex-col gap-6">
      <Button
        variant="text"
        size="sm"
        onClick={onBack}
        iconLeft={<ArrowLeft className="size-4" strokeWidth={2} />}
      >
        Back to patterns
      </Button>

      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {pattern.cefrLevel ? <Badge tone="info">{pattern.cefrLevel}</Badge> : null}
          <Badge tone="neutral">{pattern.categoryName}</Badge>
          {pattern.register ? <Badge tone="accent">{pattern.register}</Badge> : null}
          <Badge tone="success">Source verified</Badge>
          {!pattern.audioAvailable ? (
            <Badge tone="neutral">No audio in source</Badge>
          ) : null}
        </div>
        <h1 className="text-display text-ink">{pattern.title}</h1>
        <p className="max-w-3xl text-body text-ink-soft">{pattern.englishExplanation}</p>
        {pattern.contextOfUse ? (
          <p className="max-w-3xl text-meta text-ink-muted">
            Used when: {pattern.contextOfUse}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button onClick={onPractice} iconLeft={<Play className="size-4" />}>
            {detail.mastery && detail.mastery.attempts > 0
              ? "Resume practice"
              : "Start practice"}
          </Button>
          {detail.mastery ? (
            <>
              <Badge tone={STATUS_TONE[detail.mastery.status]}>
                {STATUS_LABEL[detail.mastery.status]}
              </Badge>
              <span className="text-meta text-ink-muted">
                {detail.mastery.correct}/{detail.mastery.attempts} correct ·{" "}
                {Math.round(detail.mastery.accuracy * 100)}% accuracy
              </span>
            </>
          ) : null}
        </div>
      </header>

      <Section title="Sentence template">
        <Card padding="md" className="flex flex-col gap-3">
          <TemplateLine template={pattern.germanTemplate} />
          {pattern.slots.length > 0 ? (
            <ul className="flex flex-col gap-1 border-t border-line pt-3">
              {pattern.slots.map((slot) => (
                <li key={slot.name} className="flex gap-2 text-meta">
                  <span className="font-medium text-accent">{slot.name}</span>
                  <span className="text-ink-muted">{slot.description}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <p className="text-meta text-ink-muted">{pattern.englishExplanation}</p>
        </Card>
      </Section>

      {detail.examples.length > 0 ? (
        <Section
          title="Examples"
          description={`${detail.examples.length} sourced example${detail.examples.length === 1 ? "" : "s"}`}
        >
          <ul className="flex flex-col gap-4">
            {detail.examples.map((example, index) => (
              <li key={`${example.german}-${index}`} className="flex flex-col gap-1">
                <p lang="de" className="border-l-2 border-accent/50 pl-3 text-body leading-7 text-ink">
                  {example.german}
                </p>
                {example.english ? (
                  <p className="pl-3 text-meta text-ink-muted">{example.english}</p>
                ) : (
                  <p className="pl-3 text-meta text-ink-muted">
                    No English translation in the source.
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Section>
      ) : (
        <Section title="Examples">
          <EmptyState
            compact
            title="No examples available"
            description="The source provides a template for this pattern but no example sentences. Nothing is generated to fill the gap."
          />
        </Section>
      )}

      {hasGrammar ? (
        <Section title="Grammar topics" description="Opens the grammar lesson">
          <div className="flex flex-wrap gap-2">
            {detail.grammarTopics.map((topic) => (
              <Link
                key={topic.slug}
                href={`/grammar?topic=${encodeURIComponent(topic.slug)}`}
                className={cn(
                  "rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-soft",
                  "transition-colors hover:border-accent/45 hover:bg-surface-hover hover:text-ink",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                )}
              >
                <span className="text-ink-muted">{topic.levelCode}</span> {topic.name}
              </Link>
            ))}
          </div>
        </Section>
      ) : null}

      {detail.related.length > 0 ? (
        <Section title="Related patterns">
          <div className="flex flex-wrap gap-2">
            {detail.related.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenPattern(item.id)}
                className={cn(
                  "rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-soft",
                  "transition-colors hover:border-accent/45 hover:bg-surface-hover hover:text-ink",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                )}
              >
                {item.cefrLevel ? (
                  <span className="text-ink-muted">{item.cefrLevel}</span>
                ) : null}{" "}
                {item.title}
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {pattern.sourceAttribution ? (
        <p className="border-t border-line pt-4 text-[0.6875rem] leading-4 text-ink-muted">
          Source: {pattern.sourceName} · {pattern.sourceLicense}. {pattern.sourceAttribution}
        </p>
      ) : null}
    </article>
  );
}

/* ----------------------------------------------------------------- page */

export function PatternsPage() {
  const [categories, setCategories] = useState<CategoryView[]>([]);
  const [patterns, setPatterns] = useState<PatternListItem[]>([]);
  const [stats, setStats] = useState<PatternStats | null>(null);
  const [level, setLevel] = useState<string | null>(null);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PatternDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [practising, setPractising] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(timer);
  }, [query]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (debounced.trim()) params.set("q", debounced.trim());
      if (category) params.set("category", category);
      if (level) params.set("cefr", level);
      const response = await fetch(`/api/patterns?${params.toString()}`);
      if (!response.ok) throw new Error("patterns failed");
      const data = (await response.json()) as {
        categories: CategoryView[];
        patterns: PatternListItem[];
        stats: PatternStats;
      };
      setCategories(data.categories);
      setPatterns(data.patterns);
      setStats(data.stats);
    } catch {
      setError("Sentence patterns could not be loaded.");
      setPatterns([]);
    } finally {
      setLoading(false);
    }
  }, [debounced, category, level]);

  useEffect(() => {
    void load();
  }, [load]);

  const openPattern = useCallback(async (id: string) => {
    setDetailLoading(true);
    setSelectedId(id);
    setPractising(false);
    setError(null);
    window.scrollTo({ top: 0 });
    try {
      const response = await fetch(`/api/patterns?id=${encodeURIComponent(id)}`);
      if (response.status === 404) {
        setError("That pattern is no longer available.");
        setDetail(null);
        return;
      }
      if (!response.ok) throw new Error("detail failed");
      const data = (await response.json()) as { detail: PatternDetail };
      setDetail(data.detail);
    } catch {
      setError("The pattern could not be loaded.");
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const refreshProgress = useCallback(async () => {
    if (!selectedId) return;
    try {
      const response = await fetch(`/api/patterns?id=${encodeURIComponent(selectedId)}`);
      if (!response.ok) return;
      const data = (await response.json()) as { detail: PatternDetail };
      setDetail(data.detail);
    } catch {
      /* progress refresh is non-critical */
    }
    void load();
  }, [selectedId]);

  /* -------------------------------------------------------------- detail */
  if (selectedId) {
    return (
      <PageContainer className="flex flex-col gap-6">
        <PageHeader
          title="Sentence Patterns"
          description="Practical German for real situations — browse, understand the structure, then practise building the sentence."
          meta={<Badge tone="neutral">Module 6</Badge>}
        />
        {error && !detail ? (
          <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
            {error}
          </Callout>
        ) : detailLoading || !detail ? (
          <div className="flex items-center gap-3 py-10 text-meta text-ink-muted">
            <Spinner size="sm" />
            Loading pattern…
          </div>
        ) : practising ? (
          <PracticeRunner
            detail={detail}
            onClose={() => setPractising(false)}
            onProgress={() => void refreshProgress()}
          />
        ) : (
          <PatternDetailView
            detail={detail}
            onBack={() => {
              setSelectedId(null);
              setDetail(null);
              void load();
            }}
            onOpenPattern={(id) => void openPattern(id)}
            onPractice={() => setPractising(true)}
          />
        )}
      </PageContainer>
    );
  }

  /* ---------------------------------------------------------------- list */
  return (
    <PageContainer className="flex flex-col gap-6">
      <PageHeader
        title="Sentence Patterns"
        description="Practical German for real situations: greetings, directions, shopping, appointments and more. Each pattern shows its structure, then lets you practise building it."
        meta={<Badge tone="neutral">Module 6</Badge>}
      />

      {stats ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            { label: "Patterns", value: String(stats.patterns) },
            { label: "Practised", value: String(stats.practiced) },
            { label: "Mastered", value: String(stats.mastered), tone: "text-success" },
            { label: "Needs review", value: String(stats.needingReview), tone: "text-warning" },
            {
              label: "Accuracy",
              value: stats.accuracy === null ? "—" : `${Math.round(stats.accuracy * 100)}%`,
            },
          ].map((tile) => (
            <div key={tile.label} className="rounded-lg border border-line bg-panel px-3 py-2.5">
              <p className={cn("text-title tabular-nums text-ink", tile.tone)}>{tile.value}</p>
              <p className="mt-0.5 text-[0.6875rem] leading-4 text-ink-muted">{tile.label}</p>
            </div>
          ))}
        </div>
      ) : null}

      {error ? (
        <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      <div className="flex flex-col gap-4">
        <div className="relative max-w-xl">
          <Input
            aria-label="Search sentence patterns"
            placeholder="Search — e.g. directions, price, appointment"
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

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label text-ink-muted uppercase">Level</span>
          <button
            type="button"
            onClick={() => setLevel(null)}
            aria-pressed={level === null}
            className={cn(
              "rounded-md border px-2.5 py-1 text-meta transition-colors",
              "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
              level === null
                ? "border-accent/55 bg-accent/10 text-accent"
                : "border-line bg-surface text-ink-soft hover:bg-surface-hover",
            )}
          >
            All
          </button>
          {LEVELS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setLevel(level === item ? null : item)}
              aria-pressed={level === item}
              className={cn(
                "rounded-md border px-2.5 py-1 text-meta transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                level === item
                  ? "border-accent/55 bg-accent/10 text-accent"
                  : "border-line bg-surface text-ink-soft hover:bg-surface-hover",
              )}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {categories.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setCategory(category === item.id ? null : item.id)}
              aria-pressed={category === item.id}
              className={cn(
                "rounded-full border px-3 py-1 text-meta transition-colors",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                category === item.id
                  ? "border-accent/55 bg-accent/10 text-accent"
                  : "border-line bg-surface text-ink-soft hover:bg-surface-hover",
              )}
            >
              {item.name}
              <span className="ml-1.5 text-ink-muted">{item.patternCount}</span>
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex items-center gap-3 py-8 text-meta text-ink-muted">
            <Spinner size="sm" />
            Loading patterns…
          </div>
        ) : patterns.length === 0 ? (
          <EmptyState
            icon={<Search className="size-5" strokeWidth={1.8} />}
            title={debounced ? "No patterns match your search" : "No patterns in this selection"}
            description={
              debounced
                ? "Try another keyword, or clear the search to browse by level and category."
                : "Choose another level or clear the category filter."
            }
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQuery("");
                  setCategory(null);
                  setLevel(null);
                }}
              >
                Clear filters
              </Button>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {patterns.map((pattern) => (
              <li key={pattern.id}>
                <button
                  type="button"
                  onClick={() => void openPattern(pattern.id)}
                  className={cn(
                    "flex w-full flex-col gap-1.5 rounded-lg border border-line bg-panel px-4 py-3 text-left",
                    "transition-colors hover:border-accent/45 hover:bg-surface-hover/35",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  )}
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-heading text-ink">{pattern.title}</span>
                    {pattern.cefrLevel ? <Badge tone="info">{pattern.cefrLevel}</Badge> : null}
                    <Badge tone="neutral">{pattern.categoryName}</Badge>
                    {pattern.register ? (
                      <Badge tone="accent">{pattern.register}</Badge>
                    ) : null}
                    <Badge tone={STATUS_TONE[pattern.status]}>
                      {STATUS_LABEL[pattern.status]}
                    </Badge>
                  </span>
                  <span lang="de" className="text-body text-ink-soft">
                    {pattern.germanTemplate}
                  </span>
                  {pattern.englishExplanation ? (
                    <span className="text-meta text-ink-muted">{pattern.englishExplanation}</span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PageContainer>
  );
}

export { EXERCISE_DIFFICULTY };
