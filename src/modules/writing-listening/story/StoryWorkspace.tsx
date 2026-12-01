"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, FileText, Plus } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  Section,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import { Instructions } from "../shared/components";
import { CEFR_LEVELS, type CefrLevel } from "../shared/types";
import {
  TASK_TYPES,
  TASK_TYPE_LABELS,
  templatesForLevel,
  type WritingTemplate,
} from "./templates";
import { StoryFeedback, type FeedbackData } from "./StoryFeedback";

interface Exercise {
  id: string;
  cefrLevel: string;
  topic: string;
  taskType: string;
  grammarFocus: string[];
  targetVocabulary: string[];
  minWords: number | null;
  maxWords: number | null;
  instructions: string | null;
  source: string;
}

interface SubmissionView {
  id: string;
  exerciseId: string;
  originalText: string;
  wordCount: number;
  charCount: number;
  status: string;
  submittedAt: string | null;
  overallScore: number | null;
  provider: string | null;
  model: string | null;
  categories: Array<{ category: string; score: number; comment: string }>;
  summary: {
    strengths: string[];
    weaknesses: string[];
    recommendations: string[];
    grammarLessons: string[];
    vocabulary: string[];
    summary: string;
  };
  corrections: FeedbackData["corrections"];
  correctedText: string | null;
  error: string | null;
}

const draftKey = (exerciseId: string) => `deutschwerk.writing.draft.${exerciseId}`;

const wordCountOf = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * Story Writing workspace: template/brief creation, an autosaving editor and
 * the structured evaluation view. Evaluation is delegated to the AI service;
 * when it is unavailable the text is preserved and the reason is shown.
 */
export function StoryWorkspace() {
  const [level, setLevel] = useState<CefrLevel>("A1");
  const [exercise, setExercise] = useState<Exercise | null>(null);
  const [creating, setCreating] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<WritingTemplate | null>(null);

  const [text, setText] = useState("");
  const [draftSaved, setDraftSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aiUnavailable, setAiUnavailable] = useState<string | null>(null);
  const [result, setResult] = useState<SubmissionView | null>(null);
  const [history, setHistory] = useState<SubmissionView[]>([]);
  const [aiStatus, setAiStatus] = useState<{ configured: boolean; provider: string | null; model: string | null } | null>(null);
  const restoreRef = useRef(false);

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/writing/submissions");
      if (!response.ok) return;
      const data = (await response.json()) as {
        submissions: SubmissionView[];
        ai: { configured: boolean; provider: string | null; model: string | null };
      };
      setHistory(data.submissions);
      setAiStatus(data.ai);
    } catch {
      /* history is non-critical */
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  /* ------------------------------------------------------------ creation */

  const createExercise = async (template: WritingTemplate | null, draft: Exercise | null) => {
    setCreating(true);
    setError(null);
    try {
      const response = await fetch("/api/writing/exercises", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          draft
            ? {
                cefrLevel: draft.cefrLevel,
                topic: draft.topic,
                taskType: draft.taskType,
                grammarFocus: draft.grammarFocus,
                targetVocabulary: draft.targetVocabulary,
                minWords: draft.minWords,
                maxWords: draft.maxWords,
                instructions: draft.instructions,
              }
            : {
                cefrLevel: level,
                topic: template!.topic,
                taskType: template!.taskType,
                grammarFocus: template!.grammarFocus,
                targetVocabulary: template!.targetVocabulary,
                minWords: template!.minWords,
                maxWords: template!.maxWords,
                instructions: template!.instructions,
                templateKey: template!.key,
              },
        ),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "create failed");
      }
      const data = (await response.json()) as { exercise: Exercise };
      setExercise(data.exercise);
      setResult(null);

      const saved = window.localStorage.getItem(draftKey(data.exercise.id));
      setText(saved ?? "");
      setDraftSaved(Boolean(saved));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The exercise could not be created.");
    } finally {
      setCreating(false);
    }
  };

  /* ----------------------------------------------------------- autosave */

  useEffect(() => {
    if (!exercise || restoreRef.current) return;
    restoreRef.current = true;
    const saved = window.localStorage.getItem(draftKey(exercise.id));
    if (saved) {
      setText(saved);
      setDraftSaved(true);
    }
  }, [exercise]);

  useEffect(() => {
    if (!exercise || !text) return;
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey(exercise.id), text);
        setDraftSaved(true);
      } catch {
        /* storage unavailable — the server draft is the fallback */
      }
      void fetch("/api/writing/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draft", exerciseId: exercise.id, text }),
      }).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [text, exercise]);

  /* ------------------------------------------------------------ submit */

  const submit = async () => {
    if (!exercise || submitting) return;
    setSubmitting(true);
    setError(null);
    setAiUnavailable(null);
    try {
      const response = await fetch("/api/writing/submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "evaluate", exerciseId: exercise.id, text }),
      });
      const data = (await response.json().catch(() => ({}))) as {
        submission?: SubmissionView;
        error?: string;
      };
      if (!response.ok) {
        // The text is preserved server-side either way.
        setAiUnavailable(
          data.error ?? "The evaluation could not be completed. Your text has been saved.",
        );
        if (data.submission) setResult(data.submission);
        await loadHistory();
        return;
      }
      if (data.submission) setResult(data.submission);
      try {
        window.localStorage.removeItem(draftKey(exercise.id));
      } catch {
        /* ignore */
      }
      setDraftSaved(false);
      await loadHistory();
    } catch {
      setError("Your text could not be submitted. It is still saved as a draft.");
    } finally {
      setSubmitting(false);
    }
  };

  /* ------------------------------------------------------------ render */

  if (!exercise) {
    const templates = templatesForLevel(level);
    return (
      <div className="flex flex-col gap-5">
        <Section title="Choose a writing task" description="Predefined briefs for common writing situations.">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((template) => (
              <button
                key={template.key}
                type="button"
                disabled={creating}
                onClick={() => {
                  setSelectedTemplate(template);
                  void createExercise(template, null);
                }}
                className={cn(
                  "flex flex-col gap-2 rounded-lg border border-line bg-panel px-4 py-3 text-left",
                  "transition-colors hover:border-accent/45 hover:bg-surface-hover/35",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  "disabled:cursor-not-allowed disabled:opacity-60",
                  selectedTemplate?.key === template.key && "border-accent/55",
                )}
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-heading text-ink">{template.label}</span>
                  <Badge tone="info">{template.taskType.replace(/_/g, " ")}</Badge>
                </span>
                <span className="text-meta text-ink-soft">{template.topic}</span>
                <span className="text-[0.6875rem] text-ink-muted">
                  {template.minWords}–{template.maxWords} words · {template.levels.join(", ")}
                </span>
              </button>
            ))}
          </div>
        </Section>

        {creating ? (
          <div className="flex items-center gap-3 text-meta text-ink-muted">
            <Spinner size="sm" />
            Preparing your writing task…
          </div>
        ) : null}

        {error ? (
          <Callout tone="error" title="Not created" onDismiss={() => setError(null)}>
            {error}
          </Callout>
        ) : null}
      </div>
    );
  }

  const words = wordCountOf(text);
  const minOk = exercise.minWords === null || words >= exercise.minWords;
  const maxOk = exercise.maxWords === null || words <= exercise.maxWords;

  if (result) {
    return (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-3">
          <Badge tone="success">
            <Check className="size-3" /> Submitted
          </Badge>
          <Badge tone="neutral">{exercise.cefrLevel}</Badge>
          <span className="text-meta text-ink-muted">
            {words} words · {result.submittedAt ? new Date(result.submittedAt).toLocaleString() : ""}
          </span>
          {result.provider ? (
            <span className="text-meta text-ink-muted">
              Evaluated by {result.provider} · {result.model}
            </span>
          ) : null}
        </div>

        {aiUnavailable ? (
          <Callout tone="warning" title="Evaluation unavailable">
            {aiUnavailable} Your text and this submission are stored, so nothing was lost.
          </Callout>
        ) : null}

        {result.overallScore !== null ? (
          <StoryFeedback
            feedback={{
              overall: Math.round(result.overallScore * 100),
              categories: result.categories.map((item) => ({
                category: item.category as never,
                score: item.score,
                comment: item.comment,
              })),
              ...result.summary,
              corrections: result.corrections,
              correctedText: result.correctedText ?? "",
            }}
            onSubmitAnother={() => {
              setResult(null);
              setText("");
              setDraftSaved(false);
            }}
          />
        ) : (
          <EmptyState
            title="Submitted, but not evaluated"
            description="Your text is saved. Evaluation will appear here once an AI provider is configured for this application."
            action={
              <Button variant="secondary" onClick={() => setResult(null)}>
                Back to the editor
              </Button>
            }
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {aiStatus && !aiStatus.configured ? (
        <Callout tone="info" title="AI evaluation is not configured">
          You can write and save normally. Text is only sent to an external provider when one is
          configured — without it, submissions are stored but not evaluated.
        </Callout>
      ) : aiStatus ? (
        <p className="text-[0.6875rem] text-ink-muted">
          Submitted text is sent to {aiStatus.provider} ({aiStatus.model}) for evaluation.
        </p>
      ) : null}

      {aiUnavailable ? (
        <Callout tone="warning" title="Evaluation failed" onDismiss={() => setAiUnavailable(null)}>
          {aiUnavailable}
        </Callout>
      ) : null}
      {error ? (
        <Callout tone="error" title="Error" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
        {/* ---------------------------------------------------- editor */}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-heading text-ink">{exercise.topic}</h3>
            <span className="flex items-center gap-2">
              <span className="text-meta tabular-nums text-ink-muted">
                {words} words · {text.length} characters
              </span>
              {draftSaved ? (
                <span className="text-meta text-success">Draft saved</span>
              ) : null}
            </span>
          </div>

          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={14}
            lang="de"
            placeholder="Schreibe hier deinen Text … / Write your German text here …"
            className="ds-scroll w-full rounded-lg border border-line-strong bg-surface px-4 py-3 text-body leading-7 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span
              className={cn(
                "text-meta",
                minOk && maxOk ? "text-ink-muted" : "text-warning",
              )}
            >
              {exercise.minWords || exercise.maxWords
                ? `Target ${exercise.minWords ?? "—"}–${exercise.maxWords ?? "—"} words` +
                  (!minOk ? " · write a little more" : !maxOk ? " · a little too long" : "")
                : "No word target set"}
            </span>

            <span className="flex items-center gap-2">
              <Button
                variant="text"
                size="sm"
                onClick={() => {
                  setExercise(null);
                  setResult(null);
                }}
              >
                Choose another task
              </Button>
              <Button
                onClick={() => void submit()}
                loading={submitting}
                disabled={!text.trim()}
                iconLeft={<FileText className="size-4" />}
              >
                Submit for evaluation
              </Button>
            </span>
          </div>
        </div>

        {/* ------------------------------------------------- instructions */}
        <aside className="flex flex-col gap-3">
          <Instructions
            title="Instructions"
            meta={
              <span className="flex items-center gap-1.5">
                <Badge tone="info">{exercise.cefrLevel}</Badge>
                <Badge tone="neutral">{TASK_TYPE_LABELS[exercise.taskType] ?? exercise.taskType}</Badge>
              </span>
            }
          >
            {exercise.instructions ?? "No extra instructions for this task."}
          </Instructions>

          {exercise.grammarFocus.length > 0 ? (
            <div className="rounded-lg border border-line bg-surface px-4 py-3">
              <p className="text-label text-ink-muted uppercase">Target grammar</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exercise.grammarFocus.map((item) => (
                  <Badge key={item} tone="accent">
                    {item}
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}

          {exercise.targetVocabulary.length > 0 ? (
            <div className="rounded-lg border border-line bg-surface px-4 py-3">
              <p className="text-label text-ink-muted uppercase">Target vocabulary</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {exercise.targetVocabulary.map((item) => (
                  <Badge key={item} tone="neutral">
                    <span lang="de">{item}</span>
                  </Badge>
                ))}
              </div>
            </div>
          ) : null}
        </aside>
      </div>

      {/* ------------------------------------------------------- history */}
      <Section title="Previous submissions" description="Reopen a past text and its evaluation.">
        {history.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line px-4 py-3 text-meta text-ink-muted">
            No submissions yet. Your finished texts will appear here.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {history.slice(0, 10).map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setExercise({
                      id: item.exerciseId,
                      cefrLevel: level,
                      topic: exercise?.topic ?? "Previous task",
                      taskType: exercise?.taskType ?? "story",
                      grammarFocus: [],
                      targetVocabulary: [],
                      minWords: null,
                      maxWords: null,
                      instructions: null,
                      source: "template",
                    });
                    setText(item.originalText);
                    setResult(item);
                  }}
                  className={cn(
                    "flex w-full flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-left",
                    "transition-colors hover:border-accent/45 hover:bg-surface-hover/35",
                    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  )}
                >
                  <Badge
                    tone={
                      item.status === "evaluated"
                        ? "success"
                        : item.status === "failed"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {item.status}
                  </Badge>
                  <span className="text-meta text-ink-muted">
                    {item.submittedAt ? new Date(item.submittedAt).toLocaleString() : ""}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-meta text-ink-soft">
                    {item.originalText}
                  </span>
                  <span className="text-button tabular-nums text-ink">
                    {item.overallScore === null ? "—" : `${Math.round(item.overallScore * 100)}`}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="flex items-center gap-2">
        <Plus className="size-4 text-ink-muted" aria-hidden />
        <span className="text-meta text-ink-muted">
          Custom briefs (your own topic, grammar and word limits) use the same editor.
        </span>
      </div>
    </div>
  );
}
