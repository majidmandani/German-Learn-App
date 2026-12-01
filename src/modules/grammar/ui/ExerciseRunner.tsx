"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lightbulb, X } from "lucide-react";
import { Badge, Button, Callout, Card, EmptyState, Spinner } from "@/ui";
import { cn } from "@/lib/cn";
import {
  EXERCISE_TYPE_LABELS,
  MASTERY_RULES,
  type AttemptResult,
  type ExerciseView,
  type TopicMastery,
} from "@/grammar/exercises";

interface ExerciseListResponse {
  exercises: ExerciseView[];
  mastery: TopicMastery | null;
}

interface SubmitResponse {
  needsSelfAssessment: boolean;
  result: AttemptResult | null;
  mastery: TopicMastery;
  newlyMastered?: boolean;
  correctAnswer?: string | null;
  sourcePrompt?: string | null;
}

const EVALUATION_STYLE: Record<string, { label: string; className: string }> = {
  correct: { label: "Correct", className: "border-success/45 bg-success/10 text-success" },
  self_correct: { label: "Correct (self-assessed)", className: "border-success/45 bg-success/10 text-success" },
  incorrect: { label: "Incorrect", className: "border-error/45 bg-error/10 text-error" },
  self_incorrect: { label: "Incorrect (self-assessed)", className: "border-error/45 bg-error/10 text-error" },
};

const MASTERY_LABEL: Record<TopicMastery["status"], string> = {
  not_started: "Not started",
  learning: "In progress",
  review: "Needs review",
  mastered: "Mastered",
};

/**
 * Exercise runner for one grammar topic: progressive presentation, hints,
 * immediate feedback, self-assessment for open answers, and a completion
 * summary. Content comes from `grammar_exercises`; judging from
 * `@/grammar/exercises`.
 */
export function ExerciseRunner({
  topicId,
  onClose,
  onCompleted,
}: {
  topicId: string;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const [exercises, setExercises] = useState<ExerciseView[]>([]);
  const [mastery, setMastery] = useState<TopicMastery | null>(null);
  const [index, setIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [hintsUsed, setHintsUsed] = useState(0);
  const [revealed, setRevealed] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<SubmitResponse | null>(null);
  const [summary, setSummary] = useState<{ correct: number; total: number } | null>(null);
  const [correctCount, setCorrectCount] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/grammar/exercises?topic=${encodeURIComponent(topicId)}`,
      );
      if (!response.ok) throw new Error("load failed");
      const data = (await response.json()) as ExerciseListResponse;
      setExercises(data.exercises);
      setMastery(data.mastery);
    } catch {
      setError("Exercises could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [topicId]);

  useEffect(() => {
    void load();
  }, [load]);

  const exercise = exercises[index] ?? null;
  const orderTokens = useMemo(
    () => (exercise?.exerciseType === "sentence_order" ? exercise.prompt.split(" | ") : []),
    [exercise],
  );

  const resetForNext = () => {
    setAnswer("");
    setSelected(null);
    setOutcome(null);
    setHintsUsed(0);
    setRevealed(0);
  };

  const submit = async (selfAssessment?: boolean) => {
    if (!exercise || submitting) return;
    const payload =
      exercise.exerciseType === "sentence_order"
        ? answer
        : exercise.exerciseType === "multiple_choice"
          ? (selected ?? "")
          : answer;

    if (!payload.trim() && selfAssessment === undefined) {
      setError("Enter an answer first.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/grammar/exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          exerciseId: exercise.id,
          answer: payload,
          hintsUsed,
          selfAssessment,
        }),
      });
      if (!response.ok) throw new Error("submit failed");
      const data = (await response.json()) as SubmitResponse;
      setOutcome(data);
      setMastery(data.mastery);

      if (!data.needsSelfAssessment && data.result) {
        if (data.result.evaluation === "correct" || data.result.evaluation === "self_correct") {
          setCorrectCount((value) => value + 1);
        }
      }
    } catch {
      setError("Your answer could not be saved. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const next = () => {
    if (index + 1 >= exercises.length) {
      setSummary({ correct: correctCount, total: exercises.length });
      onCompleted();
      return;
    }
    setIndex((value) => value + 1);
    resetForNext();
  };

  if (loading) {
    return (
      <div className="flex items-center gap-3 py-6 text-meta text-ink-muted">
        <Spinner size="sm" />
        Loading exercises…
      </div>
    );
  }

  if (error && exercises.length === 0) {
    return (
      <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
        {error}
      </Callout>
    );
  }

  if (exercises.length === 0) {
    return (
      <EmptyState
        title="No exercises available for this topic yet"
        description="Exercises are derived from licensed example sentences for the topic. This topic has none in the source dataset, so no exercises are shown rather than invented ones."
        action={
          <Button variant="secondary" onClick={onClose}>
            Back to lesson
          </Button>
        }
      />
    );
  }

  /* ------------------------------------------------------------ summary */
  if (summary) {
    const accuracy = summary.total > 0 ? Math.round((summary.correct / summary.total) * 100) : 0;
    return (
      <Card padding="lg" className="flex flex-col gap-4">
        <div>
          <p className="text-label text-ink-muted uppercase">Exercise set complete</p>
          <h3 className="mt-2 text-title text-ink">
            {summary.correct} of {summary.total} correct · {accuracy}%
          </h3>
        </div>

        {mastery ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface px-4 py-3">
            <span className="text-label text-ink-muted uppercase">Topic status</span>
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
              {Math.round(mastery.accuracy * 100)}% accuracy · {mastery.hintsUsed} hints used
            </span>
          </div>
        ) : null}

        <p className="text-[0.6875rem] leading-4 text-ink-muted">
          Mastery rule: {MASTERY_RULES.masteredMinExercises}+ exercises correct, ≥{" "}
          {Math.round(MASTERY_RULES.masteredAccuracy * 100)}% accuracy and ≥{" "}
          {MASTERY_RULES.masteredMinAttempts} attempts.
        </p>

        <div className="flex gap-2">
          <Button onClick={onClose}>Back to lesson</Button>
        </div>
      </Card>
    );
  }

  if (!exercise) return null;

  const resolved = outcome && !outcome.needsSelfAssessment && outcome.result;
  const style = resolved
    ? (EVALUATION_STYLE[outcome.result!.evaluation] ?? EVALUATION_STYLE.correct)
    : null;

  return (
    <Card padding="lg" className="flex flex-col gap-5">
      {/* --------------------------------------------------------- header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="accent">
            Exercise {index + 1} of {exercises.length}
          </Badge>
          <Badge tone="info">{EXERCISE_TYPE_LABELS[exercise.exerciseType]}</Badge>
          <Badge tone="neutral">Difficulty {exercise.difficulty}/5</Badge>
          {hintsUsed > 0 ? <Badge tone="warning">{hintsUsed} hint{hintsUsed > 1 ? "s" : ""}</Badge> : null}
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

      <div className="flex flex-col gap-3">
        <p className="text-heading text-ink">{exercise.instruction}</p>

        {exercise.context && exercise.context !== exercise.prompt ? (
          <p lang="de" className="border-l-2 border-line pl-3 text-meta text-ink-muted">
            {exercise.context}
          </p>
        ) : null}

        {/* ------------------------------------------------------- prompt */}
        <div className="rounded-lg border border-line bg-surface px-4 py-3">
          <p
            lang={exercise.promptLanguage}
            className={
              exercise.exerciseType === "translate_en_de" ||
              exercise.exerciseType === "short_answer"
                ? "text-body text-ink-soft"
                : "text-vocab font-medium text-ink"
            }
          >
            {exercise.prompt}
          </p>
        </div>

        {/* ------------------------------------------------------- answer */}
        {!resolved && !outcome?.needsSelfAssessment ? (
          exercise.exerciseType === "multiple_choice" ? (
            <div className="flex flex-col gap-2">
              {(exercise.options ?? []).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setSelected(option)}
                  aria-pressed={selected === option}
                  className={cn(
                    "rounded-lg border px-4 py-3 text-left text-body transition-colors",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                    selected === option
                      ? "border-accent/60 bg-accent/10 text-ink"
                      : "border-line bg-surface text-ink-soft hover:bg-surface-hover/60",
                  )}
                >
                  <span lang="en">{option}</span>
                </button>
              ))}
            </div>
          ) : exercise.exerciseType === "sentence_order" ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap gap-2">
                {orderTokens.map((token, tokenIndex) => {
                  const used = answer.split(" ").includes(token) && answer.length > 0;
                  return (
                    <button
                      key={`${token}-${tokenIndex}`}
                      type="button"
                      disabled={used || !!outcome}
                      onClick={() =>
                        setAnswer((current) =>
                          current ? `${current} ${token}` : token,
                        )
                      }
                      className={cn(
                        "rounded-md border border-line bg-surface px-2.5 py-1.5 text-body text-ink",
                        "transition-colors hover:bg-surface-hover disabled:opacity-40",
                        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                      )}
                    >
                      <span lang="de">{token}</span>
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-2">
                <p
                  lang="de"
                  className="min-h-8 flex-1 rounded-md border border-line bg-canvas px-3 py-2 text-body text-ink"
                >
                  {answer || <span className="text-ink-muted">Click the words in order…</span>}
                </p>
                <Button variant="text" size="sm" onClick={() => setAnswer("")}>
                  Clear
                </Button>
              </div>
            </div>
          ) : (
            <textarea
              value={answer}
              disabled={!!outcome}
              onChange={(event) => setAnswer(event.target.value)}
              rows={3}
              placeholder="Your answer…"
              lang={exercise.promptLanguage}
              className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none disabled:opacity-60"
            />
          )
        ) : null}

        {/* ------------------------------------------- self-assessment step */}
        {outcome?.needsSelfAssessment ? (
          <div className="flex flex-col gap-3 rounded-lg border border-warning/45 bg-warning/10 p-4">
            <p className="text-button text-warning">Check your answer against the source</p>
            <p lang="de" className="text-body text-ink">
              {outcome.sourcePrompt ?? exercise.context ?? exercise.prompt}
            </p>
            <p className="text-meta text-ink-soft">
              Your answer was not an exact match, so it is not judged automatically. Decide
              yourself whether it is correct.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void submit(true)}>
                I got it right
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void submit(false)}>
                I got it wrong
              </Button>
            </div>
          </div>
        ) : null}

        {/* ------------------------------------------------------- feedback */}
        {resolved ? (
          <div className={cn("rounded-lg border px-4 py-3", style!.className)}>
            <p className="text-button">{style!.label}</p>
            {outcome!.result!.evaluation === "incorrect" ||
            outcome!.result!.evaluation === "self_incorrect" ? (
              <p className="mt-1 text-body text-ink">
                Correct answer:{" "}
                <span lang="de" className="font-medium">
                  {outcome!.result!.correctAnswer}
                </span>
              </p>
            ) : null}
            {outcome!.result!.explanation ? (
              <p className="mt-1 text-meta text-ink-soft">{outcome!.result!.explanation}</p>
            ) : null}
            {outcome!.result!.repeatedMistake ? (
              <p className="mt-1 text-meta text-warning">
                You have missed this exercise before — it counts towards “needs review”.
              </p>
            ) : null}
          </div>
        ) : null}

        {/* ---------------------------------------------------------- hints */}
        {revealed < exercise.hints.length && !resolved ? (
          <div className="flex flex-wrap items-center gap-3">
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<Lightbulb className="size-4" />}
              onClick={() => {
                setRevealed((value) => value + 1);
                setHintsUsed((value) => value + 1);
              }}
            >
              Show hint ({exercise.hints.length - revealed} left)
            </Button>
            {exercise.hints.slice(0, revealed).map((hint, hintIndex) => (
              <span key={hintIndex} className="text-meta text-ink-muted">
                {hint}
              </span>
            ))}
          </div>
        ) : null}

        {/* -------------------------------------------------------- actions */}
        <div className="flex flex-wrap gap-2 border-t border-line pt-4">
          {!resolved && !outcome?.needsSelfAssessment ? (
            <Button onClick={() => void submit()} loading={submitting}>
              Check answer
            </Button>
          ) : null}
          {resolved ? <Button onClick={next}>Next exercise</Button> : null}
        </div>

        {exercise.sourceAttribution ? (
          <p className="text-[0.6875rem] leading-4 text-ink-muted">
            Source: {exercise.sourceAttribution}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
