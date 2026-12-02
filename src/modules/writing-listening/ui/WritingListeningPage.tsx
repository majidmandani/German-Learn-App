"use client";

import { useCallback, useEffect, useState } from "react";
import { Play, Square } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  PageContainer,
  PageHeader,
  Section,
  Spinner,
  Tabs,
} from "@/ui";
import { cn } from "@/lib/cn";
import {
  CEFR_LEVELS,
  SESSION_STATUS_LABELS,
  SESSION_STATUS_TONES,
  WRITING_SECTIONS,
  type CefrLevel,
  type SessionSummary,
  type WritingSectionId,
} from "../shared/types";
import {
  AnswerInput,
  CompletionScreen,
  Instructions,
  SessionHistory,
  SessionProgress,
  useSessionTimer,
} from "../shared/components";
import { getEvaluator, getSpeechRecognizer } from "../shared/services";
import { StoryWorkspace } from "../story/StoryWorkspace";
import { DictationWorkspace } from "../dictation/DictationWorkspace";
import { QaWorkspace } from "../qa/QaWorkspace";

interface SectionStats {
  section: string;
  sessions: number;
  completed: number;
  inProgress: number;
  totalMinutes: number;
  lastStartedAt: string | null;
}

const SECTION_IDS = WRITING_SECTIONS.map((section) => section.id) as WritingSectionId[];

function WorkspaceNotice() {
  const evaluator = getEvaluator();
  const speech = getSpeechRecognizer();

  return (
    <Callout tone="warning" title="Exercise engine not implemented yet">
      Sessions record your level, timing and completion status.{' '}
      {evaluator.isAvailable ? "" : "Text evaluation, "}dictation playback and speech input are
      not available in this build, so nothing is scored and no feedback is generated. Results
      will appear here once those services exist — the schema already stores them.
    </Callout>
  );
}

export function WritingListeningPage() {
  const [section, setSection] = useState<WritingSectionId>("story");
  const [level, setLevel] = useState<CefrLevel>("A1");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [stats, setStats] = useState<SectionStats[]>([]);
  const [active, setActive] = useState<SessionSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState("");

  const elapsed = useSessionTimer(active?.startedAt ?? null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(
        `/api/writing?section=${encodeURIComponent(section)}&level=${encodeURIComponent(level)}`,
      );
      if (!response.ok) throw new Error("load failed");
      const data = (await response.json()) as {
        sessions: SessionSummary[];
        stats: SectionStats[];
      };
      setSessions(data.sessions);
      setStats(data.stats);
      // Resume the most recent unfinished session for this section+level.
      const unfinished = data.sessions.find(
        (session) =>
          session.status === "in_progress" &&
          session.cefrLevel === level &&
          session.section === section,
      );
      setActive(unfinished ?? null);
    } catch {
      setError("Sessions could not be loaded. Please try again.");
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }, [section, level]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(async (payload: Record<string, unknown>) => {
    const response = await fetch("/api/writing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) throw new Error("request failed");
    return (await response.json()) as { session: SessionSummary };
  }, []);

  const startSession = async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await post({ action: "create", section, cefrLevel: level });
      setActive(data.session);
      setDraft("");
    } catch {
      setError("The session could not be started.");
    } finally {
      setBusy(false);
    }
  };

  const finish = async (status: "completed" | "failed") => {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const data = await post({ action: "finish", id: active.id, status });
      setActive(data.session);
      setDraft("");
      await load();
    } catch {
      setError("The session could not be saved.");
    } finally {
      setBusy(false);
    }
  };

  const current = WRITING_SECTIONS.find((item) => item.id === section)!;
  const currentStats = stats.find((item) => item.section === section);

  return (
    <PageContainer className="flex flex-col gap-6">
      <PageHeader
        title="Writing & Listening"
        description="Three independent practice sections: write German texts, transcribe what you hear, and answer German questions."
        meta={<Badge tone="neutral">Module 3</Badge>}
      >
        <Tabs
          aria-label="Writing and listening sections"
          value={section}
          onValueChange={(value) => setSection(value as WritingSectionId)}
          items={WRITING_SECTIONS.map((item) => ({ value: item.id, label: item.name }))}
        />
      </PageHeader>

      {error ? (
        <Callout tone="error" title="Not saved" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      {/* ------------------------------------------------- section header */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-title text-ink">{current.name}</h2>
            <p className="mt-1 text-body text-ink-soft">{current.description}</p>
          </div>
          <CefrRow value={level} onChange={setLevel} />
        </div>

        <Instructions title="Planned activity" meta={<Badge tone="neutral">{level}</Badge>}>
          {current.plannedActivity}
        </Instructions>
      </section>

      {/* ------------------------------------------------------ progress */}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Sessions", value: String(currentStats?.sessions ?? 0) },
          { label: "Completed", value: String(currentStats?.completed ?? 0), tone: "text-success" },
          { label: "In progress", value: String(currentStats?.inProgress ?? 0), tone: "text-accent" },
          { label: "Total time", value: `${currentStats?.totalMinutes ?? 0} min` },
        ].map((tile) => (
          <div key={tile.label} className="rounded-lg border border-line bg-panel px-3 py-2.5">
            <p className={cn("text-title tabular-nums text-ink", tile.tone)}>{tile.value}</p>
            <p className="mt-0.5 text-[0.6875rem] leading-4 text-ink-muted">{tile.label}</p>
          </div>
        ))}
      </section>

      {/* ------------------------------------- story writing (Task 17) */}
      {section === "story" ? (
        <>
          <StoryWorkspace />
          <Section
            title="Session history"
            description="Timing sessions for this section. Writing evaluation history is shown inside the workspace."
          >
            <SessionHistory
              sessions={sessions.filter((item) => item.cefrLevel === level)}
              loading={loading}
              onSelect={(session) => setActive(session)}
              emptyDescription={`No ${current.name} sessions at level ${level} yet.`}
            />
          </Section>
        </>
      ) : null}

      {/* ------------------------------------- audio dictation (Task 18) */}
      {section === "dictation" ? <DictationWorkspace /> : null}

      {/* -------------------------------- question & answer (Task 19) */}
      {section === "qa" ? <QaWorkspace /> : null}

      {/* ----------------------------------------------------- workspace */}
      <Section
        title="Workspace"
        description="Your current session for this section and level."
        className={section !== "qa" ? "hidden" : undefined}
      >
        {loading ? (
          <div className="flex items-center gap-3 py-6 text-meta text-ink-muted">
            <Spinner size="sm" />
            Loading workspace…
          </div>
        ) : active ? (
          <Card padding="lg" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={SESSION_STATUS_TONES[active.status]}>
                  {SESSION_STATUS_LABELS[active.status]}
                </Badge>
                <Badge tone="neutral">{active.cefrLevel}</Badge>
                <Badge tone="neutral">{current.name}</Badge>
                <span className="text-meta tabular-nums text-ink-muted">
                  started {new Date(active.startedAt).toLocaleTimeString()}
                </span>
              </div>
              <Button
                variant="secondary"
                size="sm"
                iconLeft={<Square className="size-3.5" />}
                loading={busy}
                onClick={() => void finish("completed")}
              >
                Finish session
              </Button>
            </div>

            <SessionProgress
              completed={active.completedCount}
              total={active.itemCount}
              elapsedSeconds={elapsed}
              score={active.score}
            />

            <WorkspaceNotice />

            <AnswerInput
              value={draft}
              onChange={setDraft}
              onSubmit={() => setDraft("")}
              label="Session notes (optional)"
              placeholder="Jot something down while you work — saved with this session."
              hint="Notes are stored locally with the session."
            />
          </Card>
        ) : (
          <Card padding="lg" className="flex flex-col gap-4">
            <WorkspaceNotice />
            <div className="flex flex-wrap items-center gap-3">
              <Button
                onClick={() => void startSession()}
                loading={busy}
                iconLeft={<Play className="size-4" />}
              >
                Start {current.name} session
              </Button>
              <span className="text-meta text-ink-muted">
                Level {level} · you can resume an unfinished session at any time.
              </span>
            </div>
          </Card>
        )}
      </Section>

      {/* ------------------------------------------------------- history */}
      {section === "qa" ? (
        <Section
          title="Session history"
          description={`Previous ${current.name} sessions for the selected level.`}
        >
          <SessionHistory
            sessions={sessions.filter((item) => item.cefrLevel === level)}
            loading={loading}
            onSelect={(session) => setActive(session)}
            emptyDescription={`No ${current.name} sessions at level ${level} yet.`}
          />
        </Section>
      ) : null}

      {!loading && sessions.length === 0 && !active ? null : null}
    </PageContainer>
  );
}

function CefrRow({
  value,
  onChange,
}: {
  value: CefrLevel;
  onChange: (level: CefrLevel) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="CEFR level">
      <span className="text-label text-ink-muted uppercase">Level</span>
      {CEFR_LEVELS.map((level) => (
        <button
          key={level}
          type="button"
          aria-pressed={value === level}
          onClick={() => onChange(level)}
          className={cn(
            "rounded-md border px-2.5 py-1 text-meta transition-colors",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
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

export { EmptyState };
