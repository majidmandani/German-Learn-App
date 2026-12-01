"use client";

import { useEffect, useState } from "react";
import { Badge, Button, Card, EmptyState, Spinner } from "@/ui";
import { cn } from "@/lib/cn";
import {
  CEFR_LEVELS,
  SESSION_STATUS_LABELS,
  SESSION_STATUS_TONES,
  type CefrLevel,
  type SessionStatus,
  type SessionSummary,
} from "./types";

/* ------------------------------------------------------- CEFR selection */

export function CefrSelector({
  value,
  onChange,
  disabled = false,
  label = "Level",
}: {
  value: CefrLevel;
  onChange: (level: CefrLevel) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-label text-ink-muted uppercase">{label}</span>
      {CEFR_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          disabled={disabled}
          aria-pressed={value === level}
          onClick={() => onChange(level)}
          className={cn(
            "rounded-md border px-2.5 py-1 text-meta transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
            "disabled:cursor-not-allowed disabled:opacity-50",
            value === level
              ? "border-accent/55 bg-accent/10 text-accent"
              : "border-line bg-surface text-ink-soft hover:bg-surface-hover",
          )}
        >
          {level}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------- guidance */

export function Instructions({
  title,
  children,
  meta,
}: {
  title: string;
  children: React.ReactNode;
  meta?: React.ReactNode;
}) {
  return (
    <div className="rounded-lg border border-line bg-surface px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-button text-ink">{title}</p>
        {meta}
      </div>
      <p className="mt-1 text-meta leading-5 text-ink-muted">{children}</p>
    </div>
  );
}

/* -------------------------------------------------------- session clock */

/** Seconds elapsed since a session started, ticking once a second. */
export function useSessionTimer(startedAt: string | null): number {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    if (!startedAt) return;
    const started = new Date(startedAt).getTime();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [startedAt]);

  return elapsed;
}

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

/* ------------------------------------------------------------- progress */

export function SessionProgress({
  completed,
  total,
  elapsedSeconds,
  score,
}: {
  completed: number;
  total: number;
  elapsedSeconds?: number;
  score: number | null;
}) {
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return (
    <div className="flex flex-wrap items-center gap-4">
      <div className="min-w-40 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-meta text-ink-muted">Progress</span>
          <span className="text-meta tabular-nums text-ink-soft">
            {completed}/{total}
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-line-strong"
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-[var(--duration-base)]"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      {elapsedSeconds !== undefined ? (
        <span className="text-meta tabular-nums text-ink-muted">
          {formatDuration(elapsedSeconds)} elapsed
        </span>
      ) : null}

      <span className="text-meta text-ink-muted">
        Score:{" "}
        <span className="text-ink-soft">
          {score === null ? "not scored yet" : `${Math.round(score * 100)}%`}
        </span>
      </span>
    </div>
  );
}

/* --------------------------------------------------------- answer input */

export function AnswerInput({
  value,
  onChange,
  onSubmit,
  placeholder,
  label = "Your answer",
  disabled = false,
  submitting = false,
  maxLength = 2000,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  placeholder?: string;
  label?: string;
  disabled?: boolean;
  submitting?: boolean;
  maxLength?: number;
  hint?: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor="wl-answer" className="text-label font-medium text-ink-soft uppercase">
          {label}
        </label>
        <span className="text-[0.6875rem] tabular-nums text-ink-muted">
          {value.length}/{maxLength}
        </span>
      </div>
      <textarea
        id="wl-answer"
        rows={4}
        value={value}
        maxLength={maxLength}
        disabled={disabled || submitting}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onSubmit();
          }
        }}
        className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none disabled:opacity-60"
      />
      <div className="flex items-center justify-between gap-3">
        <span className="text-[0.6875rem] text-ink-muted">
          {hint ?? "Ctrl/Cmd + Enter to submit"}
        </span>
        <Button onClick={onSubmit} loading={submitting} disabled={!value.trim()}>
          Submit
        </Button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- completion */

export function CompletionScreen({
  session,
  onBack,
  onRestart,
  note,
}: {
  session: SessionSummary;
  onBack: () => void;
  onRestart?: () => void;
  note?: string;
}) {
  return (
    <Card padding="lg" className="flex flex-col gap-4">
      <div>
        <p className="text-label text-ink-muted uppercase">Session complete</p>
        <h3 className="mt-2 text-title text-ink">
          {session.completedCount} of {session.itemCount} completed ·{" "}
          {Math.round(session.durationSeconds / 60)} min
        </h3>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={SESSION_STATUS_TONES[session.status]}>
          {SESSION_STATUS_LABELS[session.status]}
        </Badge>
        <Badge tone="neutral">{session.cefrLevel}</Badge>
        <span className="text-meta text-ink-muted">
          {session.score === null
            ? "No score — this session was not evaluated."
            : `Score ${Math.round(session.score * 100)}%`}
        </span>
      </div>

      <p className="text-meta leading-5 text-ink-muted">
        {note ??
          "Session timing and status are stored locally. Detailed evaluation becomes available when this section's engine is implemented."}
      </p>

      <div className="flex flex-wrap gap-2">
        <Button onClick={onBack}>Back to sections</Button>
        {onRestart ? (
          <Button variant="secondary" onClick={onRestart}>
            Start another session
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/* ---------------------------------------------------------- empty states */

export function SectionEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return <EmptyState title={title} description={description} action={action} />;
}

export function SessionHistory({
  sessions,
  onSelect,
  loading = false,
  emptyDescription = "Sessions you start will appear here with their level, status and duration.",
}: {
  sessions: SessionSummary[];
  onSelect?: (session: SessionSummary) => void;
  loading?: boolean;
  emptyDescription?: string;
}) {
  if (loading) {
    return (
      <div className="flex items-center gap-3 py-4 text-meta text-ink-muted">
        <Spinner size="sm" />
        Loading history…
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-line px-4 py-3 text-meta text-ink-muted">
        {emptyDescription}
      </p>
    );
  }

  return (
    <ul className="flex flex-col gap-2">
      {sessions.map((session) => (
        <li key={session.id}>
          <button
            type="button"
            onClick={() => onSelect?.(session)}
            className={cn(
              "flex w-full flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 text-left",
              "transition-colors hover:border-accent/45 hover:bg-surface-hover/35",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
            )}
          >
            <Badge tone={SESSION_STATUS_TONES[session.status]}>
              {SESSION_STATUS_LABELS[session.status]}
            </Badge>
            <Badge tone="neutral">{session.cefrLevel}</Badge>
            <span className="text-meta text-ink-soft">
              {new Date(session.startedAt).toLocaleDateString(undefined, {
                year: "numeric",
                month: "short",
                day: "numeric",
              })}
            </span>
            <span className="text-meta tabular-nums text-ink-muted">
              {session.completedCount}/{session.itemCount} ·{" "}
              {Math.round(session.durationSeconds / 60)} min
            </span>
            <span className="ml-auto text-meta text-ink-muted">
              {session.score === null ? "not scored" : `${Math.round(session.score * 100)}%`}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export { CEFR_LEVELS };
export type { CefrLevel };
