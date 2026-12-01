"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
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
import { SENTENCE_DIAGRAMS, type SentenceDiagram } from "@/grammar/curriculum";
import type {
  GrammarLesson as GrammarLessonPayload,
  GrammarProgressStatus,
} from "@/grammar/grammarTypes";
import type { TopicMastery } from "@/grammar/exercises";
import { ExerciseRunner } from "./ExerciseRunner";

const MASTERY_LABEL: Record<TopicMastery["status"], string> = {
  not_started: "Not started",
  learning: "In progress",
  review: "Needs review",
  mastered: "Mastered",
};

const PROGRESS_OPTIONS = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
];

const ROLE_STYLE: Record<string, string> = {
  subject: "border-info/45 bg-info/10 text-info",
  finiteVerb: "border-accent/55 bg-accent/12 text-accent",
  object: "border-line bg-surface text-ink-soft",
  prefix: "border-warning/50 bg-warning/10 text-warning",
  verbStem: "border-accent/55 bg-accent/12 text-accent",
  adverbial: "border-success/45 bg-success/10 text-success",
  other: "border-line bg-surface text-ink-muted",
};

/**
 * Structured sentence breakdown. Slots are fixed data, not prose: the diagram
 * only restates the rule recorded as that topic's own scope.
 */
function SentenceStructure({ diagram }: { diagram: SentenceDiagram }) {
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-surface p-4">
      <p className="text-label text-ink-muted uppercase">{diagram.title}</p>
      <div className="flex flex-wrap items-stretch gap-2">
        {diagram.slots.map((slot, index) => (
          <div key={`${slot.label}-${index}`} className="flex items-stretch gap-2">
            <div
              className={cn(
                "flex min-w-24 flex-col items-center justify-center rounded-md border px-3 py-2 text-center",
                ROLE_STYLE[slot.role] ?? ROLE_STYLE.other,
              )}
            >
              <span className="text-meta font-medium">{slot.label}</span>
              <span className="text-[0.625rem] opacity-70">
                {slot.role === "finiteVerb" || slot.role === "verbStem"
                  ? "verb"
                  : slot.role === "prefix"
                    ? "prefix"
                    : slot.role}
              </span>
            </div>
            {index < diagram.slots.length - 1 ? (
              <span className="self-center text-ink-muted" aria-hidden>
                →
              </span>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

function TargetIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      aria-hidden
    >
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="12" cy="12" r="1.5" fill="currentColor" />
    </svg>
  );
}

function Section({
  title,
  children,
  hint,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3 border-t border-line pt-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-heading text-ink">{title}</h3>
        {hint ? <span className="text-meta text-ink-muted">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}

/** One grammar lesson: overview, explanation, diagram, examples, mistakes, links. */
export function GrammarLesson({
  slug,
  onBack,
  onOpenTopic,
  onProgressChanged,
}: {
  slug: string;
  onBack: () => void;
  onOpenTopic: (slug: string) => void;
  onProgressChanged: () => void;
}) {
  const [lesson, setLesson] = useState<GrammarLessonPayload | null>(null);
  const [status, setStatus] = useState<GrammarProgressStatus>("not_started");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [progressError, setProgressError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exerciseCount, setExerciseCount] = useState(0);
  const [mastery, setMastery] = useState<TopicMastery | null>(null);
  const [showExercises, setShowExercises] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [lessonResponse, exerciseResponse] = await Promise.all([
        fetch(`/api/grammar/topic?slug=${encodeURIComponent(slug)}`),
        fetch(`/api/grammar/exercises?topic=${encodeURIComponent(slug)}`),
      ]);

      if (lessonResponse.status === 404) {
        setError("This topic could not be found.");
        setLesson(null);
        return;
      }
      if (!lessonResponse.ok) throw new Error("lesson failed");

      const data = (await lessonResponse.json()) as { lesson: GrammarLessonPayload };
      setLesson(data.lesson);
      setStatus(data.lesson.topic.progress);

      if (exerciseResponse.ok) {
        const exerciseData = (await exerciseResponse.json()) as {
          exercises: unknown[];
          mastery: TopicMastery | null;
        };
        setExerciseCount(exerciseData.exercises.length);
        setMastery(exerciseData.mastery);
      }
    } catch {
      setError("The lesson could not be loaded. Please try again.");
      setLesson(null);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  const changeProgress = async (next: GrammarProgressStatus) => {
    const previous = status;
    setStatus(next);
    setSaving(true);
    setProgressError(null);
    try {
      const response = await fetch("/api/grammar/topic", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug, status: next }),
      });
      if (!response.ok) throw new Error("progress failed");
      onProgressChanged();
    } catch {
      setStatus(previous);
      setProgressError("Your progress could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-10 text-meta text-ink-muted">
        <Spinner size="sm" />
        Loading lesson…
      </div>
    );
  }

  if (error || !lesson) {
    return (
      <div className="flex flex-col gap-4">
        <Button
          variant="text"
          size="sm"
          onClick={onBack}
          iconLeft={<ArrowLeft className="size-4" strokeWidth={2} />}
        >
          Back to topics
        </Button>
        <EmptyState
          title="Lesson unavailable"
          description={error ?? "This topic has no content yet."}
          action={
            <Button variant="secondary" onClick={onBack}>
              Back to topics
            </Button>
          }
        />
      </div>
    );
  }

  const { topic, explanation, examples, mistakes, prerequisites, related } = lesson;
  const diagram = SENTENCE_DIAGRAMS[topic.slug] ?? null;
  const hasContent =
    !!explanation || examples.length > 0 || mistakes.length > 0 || !!diagram;

  return (
    <article className="flex flex-col gap-6">
      <Button
        variant="text"
        size="sm"
        onClick={onBack}
        iconLeft={<ArrowLeft className="size-4" strokeWidth={2} />}
      >
        Back to topics
      </Button>

      {progressError ? (
        <Callout tone="error" title="Not saved" onDismiss={() => setProgressError(null)}>
          {progressError}
        </Callout>
      ) : null}

      {/* --------------------------------------------------------- overview */}
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="info">{topic.levelCode}</Badge>
          <Badge tone="neutral">{topic.categoryName}</Badge>
          <Badge tone="neutral">
            Difficulty {topic.difficulty}/5
          </Badge>
          <Badge tone={topic.progress === "completed" ? "success" : topic.progress === "in_progress" ? "accent" : "neutral"}>
            {PROGRESS_OPTIONS.find((option) => option.value === topic.progress)?.label}
          </Badge>
        </div>

        <h1 className="text-display text-ink">{topic.name}</h1>

        {topic.germanTerms.length > 0 ? (
          <p className="text-body text-accent-secondary">
            {topic.germanTerms.join(" · ")}
          </p>
        ) : null}

        {topic.shortDescription ? (
          <p className="max-w-3xl text-body text-ink-soft">{topic.shortDescription}</p>
        ) : null}

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-56">
            <Select
              label="My progress"
              value={status}
              disabled={saving}
              onChange={(event) => void changeProgress(event.target.value as GrammarProgressStatus)}
              options={PROGRESS_OPTIONS}
            />
          </div>
          {topic.contentStatus === "structure_only" ? (
            <span className="text-meta text-ink-muted">
              Only the curriculum structure exists for this topic.
            </span>
          ) : null}
        </div>
      </header>

      {!hasContent ? (
        <EmptyState
          title="Content not available yet"
          description="This topic exists in the curriculum, but no licensed explanation has been imported for it. Nothing is shown rather than an unverified description."
        />
      ) : null}

      {/* ------------------------------------------------------ explanation */}
      {explanation ? (
        <Section title="Explanation" hint={explanation.source ? explanation.source.name : undefined}>
          <div className="flex flex-col gap-4">
            <p className="max-w-3xl text-body leading-7 text-ink">
              {explanation.english}
            </p>

            {explanation.whenWhy ? (
              <div className="flex flex-col gap-1">
                <p className="text-label text-ink-muted uppercase">When and why</p>
                <p className="max-w-3xl text-body text-ink-soft">{explanation.whenWhy}</p>
              </div>
            ) : null}

            {explanation.formula ? (
              <div className="flex flex-col gap-1">
                <p className="text-label text-ink-muted uppercase">Structure</p>
                <p
                  lang="de"
                  className="rounded-md border border-line bg-surface px-3 py-2 font-phonetic text-ipa text-ink"
                >
                  {explanation.formula}
                </p>
              </div>
            ) : null}

            {explanation.conditions ? (
              <div className="flex flex-col gap-1">
                <p className="text-label text-ink-muted uppercase">Conditions</p>
                <p className="max-w-3xl text-body text-ink-soft">{explanation.conditions}</p>
              </div>
            ) : null}

            {explanation.exceptions ? (
              <div className="flex flex-col gap-1">
                <p className="text-label text-ink-muted uppercase">Exceptions</p>
                <p className="max-w-3xl text-body text-warning">{explanation.exceptions}</p>
              </div>
            ) : null}

            {explanation.source ? (
              <p className="text-[0.6875rem] leading-4 text-ink-muted">
                Source: {explanation.source.name} · {explanation.source.license}.
              </p>
            ) : null}
          </div>
        </Section>
      ) : null}

      {/* ---------------------------------------------------------- diagram */}
      {diagram ? (
        <Section title="Sentence structure">
          <SentenceStructure diagram={diagram} />
        </Section>
      ) : null}

      {/* --------------------------------------------------------- examples */}
      {examples.length > 0 ? (
        <Section
          title="Examples"
          hint={`${examples.length} sourced example${examples.length === 1 ? "" : "s"}`}
        >
          <ul className="flex flex-col gap-4">
            {examples.map((example, index) => (
              <li key={`${example.german}-${index}`} className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p
                    lang="de"
                    className="max-w-3xl border-l-2 border-accent/50 pl-3 text-body leading-7 text-ink"
                  >
                    {example.highlight ? (
                      <>
                        {example.german.split(example.highlight).map((part, partIndex, all) => (
                          <span key={partIndex}>
                            {part}
                            {partIndex < all.length - 1 ? (
                              <mark className="rounded-sm bg-accent/16 px-0.5 text-accent">
                                {example.highlight}
                              </mark>
                            ) : null}
                          </span>
                        ))}
                      </>
                    ) : (
                      example.german
                    )}
                  </p>
                  {example.english ? (
                    <span className="text-meta text-ink-muted">↳ translation below</span>
                  ) : null}
                </div>
                {example.english ? (
                  <p className="pl-3 text-meta leading-5 text-ink-muted">
                    {example.english}
                  </p>
                ) : (
                  <p className="pl-3 text-meta text-ink-muted">
                    No English translation in the source for this example.
                  </p>
                )}
                {example.explanation ? (
                  <p className="pl-3 text-meta leading-5 text-ink-soft">
                    {example.explanation}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {/* --------------------------------------------------------- mistakes */}
      {mistakes.length > 0 ? (
        <Section title="Common mistakes">
          <ul className="flex flex-col gap-3">
            {mistakes.map((mistake, index) => (
              <li
                key={`${mistake.incorrect}-${index}`}
                className="rounded-lg border border-line bg-panel p-4"
              >
                <p lang="de" className="text-body text-error line-through">
                  {mistake.incorrect}
                </p>
                <p lang="de" className="mt-1 text-body text-success">
                  {mistake.correct}
                </p>
                <p className="mt-2 text-meta leading-5 text-ink-soft">{mistake.explanation}</p>
                {mistake.ruleText ? (
                  <p className="mt-1 text-meta text-ink-muted">Rule: {mistake.ruleText}</p>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-[0.6875rem] text-ink-muted">
            Entries listed here are grammatical errors recorded in the source — stylistic
            alternatives are not shown as mistakes.
          </p>
        </Section>
      ) : null}

      {/* ---------------------------------------------------------- exercises */}
      <Section
        title="Exercises"
        hint={
          exerciseCount > 0
            ? `${exerciseCount} exercise${exerciseCount === 1 ? "" : "s"} available`
            : "None available yet"
        }
      >
        {showExercises ? (
          <ExerciseRunner
            topicId={topic.slug}
            onClose={() => setShowExercises(false)}
            onCompleted={() => {
              void load();
              onProgressChanged();
            }}
          />
        ) : exerciseCount === 0 ? (
          <EmptyState
            compact
            title="No exercises for this topic yet"
            description="Exercises are derived from licensed example sentences attached to the topic. None exist in the source dataset, so none are shown."
          />
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => setShowExercises(true)}
              iconLeft={<TargetIcon />}
            >
              {mastery && mastery.attempts > 0 ? "Resume exercises" : "Start exercises"}
            </Button>
            {mastery ? (
              <>
                <Badge
                  tone={
                    mastery.status === "mastered"
                      ? "success"
                      : mastery.status === "review"
                        ? "warning"
                        : mastery.status === "learning"
                          ? "accent"
                          : "neutral"
                  }
                >
                  {MASTERY_LABEL[mastery.status]}
                </Badge>
                <span className="text-meta text-ink-muted">
                  {mastery.correct}/{mastery.attempts} correct ·{" "}
                  {Math.round(mastery.accuracy * 100)}% accuracy ·{" "}
                  {mastery.exercisesCorrect}/{mastery.exercisesTotal} exercises
                </span>
              </>
            ) : null}
          </div>
        )}
      </Section>

      {/* ----------------------------------------------------- related topics */}
      {prerequisites.length > 0 || related.length > 0 ? (
        <Section title="Related topics">
          <div className="flex flex-col gap-4">
            {prerequisites.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-muted uppercase">Study these first</p>
                <div className="flex flex-wrap gap-2">
                  {prerequisites.map((item) => (
                    <button
                      key={`prereq-${item.slug}`}
                      type="button"
                      onClick={() => onOpenTopic(item.slug)}
                      className={cn(
                        "rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-soft",
                        "transition-colors hover:border-accent/45 hover:bg-surface-hover hover:text-ink",
                        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      )}
                    >
                      <span className="text-ink-muted">{item.levelCode}</span> {item.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            {related.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-muted uppercase">Related</p>
                <div className="flex flex-wrap gap-2">
                  {related.map((item) => (
                    <button
                      key={`related-${item.slug}`}
                      type="button"
                      onClick={() => onOpenTopic(item.slug)}
                      className={cn(
                        "rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-soft",
                        "transition-colors hover:border-accent/45 hover:bg-surface-hover hover:text-ink",
                        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      )}
                    >
                      <span className="text-ink-muted">{item.levelCode}</span> {item.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}
    </article>
  );
}

export type { SentenceDiagram };
