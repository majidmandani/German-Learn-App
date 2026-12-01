"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Headphones, Play, RotateCcw } from "lucide-react";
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
import { CefrSelector, Instructions } from "../shared/components";
import { CEFR_LEVELS, type CefrLevel } from "../shared/types";

interface DictationExercise {
  id: string;
  entryId: string;
  cefrLevel: string;
  difficulty: number;
  referenceText: string;
  audioUrl: string | null;
  audioAttribution: string | null;
  wordCount: number;
  partOfSpeech: string | null;
  meanings: string[];
  sourceName: string | null;
  sourceLicense: string | null;
  sourceAttribution: string | null;
  playCount: number;
  canPlay: boolean;
  status: string | null;
}

interface DictationResult {
  comparison: {
    overall: number;
    spelling: number;
    capitalization: number;
    punctuation: number;
    missingWords: string[];
    extraWords: string[];
    differences: Array<{ kind: string; explanation: string; reference: string; actual: string }>;
    corrected: string;
  };
  feedback: { summary: string; tips: string[] };
}

interface HistoryItem {
  id: string;
  cefrLevel: string;
  accuracy: number | null;
  spellingAccuracy: number | null;
  playCount: number;
  submittedAt: string | null;
  submission: string | null;
  correctedText: string | null;
}

const SCORE_LABELS: Array<{ key: keyof DictationResult["comparison"]; label: string }> = [
  { key: "overall", label: "Overall accuracy" },
  { key: "spelling", label: "Spelling" },
  { key: "punctuation", label: "Punctuation" },
  { key: "capitalization", label: "Capitalisation" },
];

/**
 * Audio Dictation workspace.
 *
 * Playback is limited to two plays per exercise and the limit is enforced by
 * the server (the counter lives on the exercise row), so reloading or
 * restarting does not restore replays. Evaluation is local German-aware text
 * comparison — no speech recognition and no synthetic audio.
 */
export function DictationWorkspace() {
  const [level, setLevel] = useState<CefrLevel>("A1");
  const [exercise, setExercise] = useState<DictationExercise | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [playCount, setPlayCount] = useState(0);
  const [replaying, setReplaying] = useState(false);

  const [text, setText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<DictationResult | null>(null);
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const audioRef = useRef<HTMLAudioElement>(null);
  const autoPlayedRef = useRef<string | null>(null);

  const maxPlays = 2;
  const remaining = Math.max(0, maxPlays - playCount);

  const loadHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/dictation?history=1");
      if (!response.ok) return;
      const data = (await response.json()) as { history: HistoryItem[] };
      setHistory(data.history);
    } catch {
      /* history is non-critical */
    }
  }, []);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  /** Server-authorised playback: the counter is the source of truth. */
  const requestPlayback = useCallback(async () => {
    if (!exercise) return false;
    setReplaying(true);
    setError(null);
    try {
      const response = await fetch("/api/dictation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "play",
          cefrLevel: exercise.cefrLevel,
          exerciseRef: exercise.id,
        }),
      });
      if (!response.ok) throw new Error("play failed");
      const data = (await response.json()) as { playCount: number; canPlay: boolean };
      setPlayCount(data.playCount);
      // The play has been counted, so perform it unless it was refused.
      if (data.playCount > 0 && audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play().catch(() => setAudioError("load"));
        return true;
      }
      return false;
    } catch {
      setError("The audio could not be played. Check your connection and try again.");
      return false;
    } finally {
      setReplaying(false);
    }
  }, [exercise]);

  const loadExercise = async () => {
    setLoading(true);
    setError(null);
    setAudioError(null);
    setResult(null);
    setText("");
    setPlayCount(0);
    autoPlayedRef.current = null;
    try {
      const response = await fetch(`/api/dictation?level=${encodeURIComponent(level)}`);
      if (!response.ok) throw new Error("load failed");
      const data = (await response.json()) as {
        exercise: DictationExercise | null;
        reason?: string;
      };
      if (!data.exercise) {
        setExercise(null);
        setError(
          data.reason === "no-audio-at-level"
            ? `No recorded German audio is available at level ${level} yet.`
            : "No dictation exercise is available.",
        );
        return;
      }
      setExercise(data.exercise);
      setPlayCount(data.exercise.playCount);
    } catch {
      setError("Exercises could not be loaded. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  // Auto-play exactly once when a fresh exercise appears.
  useEffect(() => {
    if (!exercise || autoPlayedRef.current === exercise.id) return;
    if (playCount > 0) {
      // Resumed exercise: the replay budget already spent stays spent.
      autoPlayedRef.current = exercise.id;
      return;
    }
    autoPlayedRef.current = exercise.id;
    void requestPlayback();
  }, [exercise, playCount, requestPlayback]);

  const submit = async () => {
    if (!exercise || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const response = await fetch("/api/dictation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "submit",
          cefrLevel: exercise.cefrLevel,
          exerciseRef: exercise.id,
          submission: text,
        }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? "submit failed");
      }
      setResult((await response.json()) as DictationResult);
      await loadHistory();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Your transcription could not be scored.");
    } finally {
      setSubmitting(false);
    }
  };

  const words = text.trim().split(/\s+/).filter(Boolean).length;

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------- level bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CefrSelector value={level} onChange={(next) => setLevel(next)} label="Dictation level" />
        <Button
          onClick={() => void loadExercise()}
          loading={loading}
          iconLeft={<Headphones className="size-4" />}
        >
          {exercise ? "Next exercise" : "Load exercise"}
        </Button>
      </div>

      {error ? (
        <Callout tone="error" title="Unavailable" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      {!exercise && !loading ? (
        <EmptyState
          icon={<Headphones className="size-5" strokeWidth={1.8} />}
          title="German audio dictation"
          description="Choose a level and load an exercise. Each exercise uses an authentic German recording from the imported dictionary dataset — no synthetic speech is substituted."
        />
      ) : null}

      {loading && !exercise ? (
        <div className="flex items-center gap-3 py-6 text-meta text-ink-muted">
          <Spinner size="sm" />
          Loading exercise…
        </div>
      ) : null}

      {exercise ? (
        <>
          {/* -------------------------------------------------- listening */}
          <Card padding="lg" className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="info">{exercise.cefrLevel}</Badge>
                <Badge tone="neutral">Difficulty {exercise.difficulty}/5</Badge>
                <Badge tone="neutral">{exercise.wordCount} word{exercise.wordCount === 1 ? "" : "s"}</Badge>
                {exercise.partOfSpeech ? (
                  <Badge tone="accent">{exercise.partOfSpeech}</Badge>
                ) : null}
              </div>
              <span className="text-meta tabular-nums text-ink-muted">
                {remaining} replay{remaining === 1 ? "" : "s"} left
              </span>
            </div>

            <Instructions title="Instructions">
              Listen to the German audio and type exactly what you hear. The recording plays once
              automatically and you may replay it {maxPlays - 1} more time{maxPlays - 1 === 1 ? "" : "s"}.
              After that the audio is locked for this exercise.
            </Instructions>

            <audio
              ref={audioRef}
              src={exercise.audioUrl ?? undefined}
              preload="auto"
              onEnded={() => undefined}
              onError={() =>
                setAudioError(
                  "The recording could not be loaded. It is hosted on an external source and no substitute audio is used.",
                )
              }
              className="hidden"
            />

            {audioError ? (
              <Callout tone="error" title="Audio unavailable">
                {audioError}
              </Callout>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  variant="secondary"
                  onClick={() => void requestPlayback()}
                  loading={replaying}
                  disabled={remaining <= 0}
                  iconLeft={
                    remaining > 0 ? <Play className="size-4" /> : <RotateCcw className="size-4" />
                  }
                >
                  {remaining > 0 ? `Replay (${remaining} left)` : "No replays left"}
                </Button>
                {remaining <= 0 ? (
                  <span className="text-meta text-ink-muted">
                    Playback for this exercise is finished.
                  </span>
                ) : null}
              </div>
            )}

            {exercise.sourceAttribution ? (
              <p className="text-[0.6875rem] leading-4 text-ink-muted">
                Recording: {exercise.audioAttribution ?? "Wikimedia Commons"} · via{" "}
                {exercise.sourceName} ({exercise.sourceLicense}).
              </p>
            ) : null}
          </Card>

          {/* ------------------------------------------------ transcription */}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-heading text-ink">Your transcription</h3>
                <span className="text-meta tabular-nums text-ink-muted">{words} words</span>
              </div>
              <textarea
                value={text}
                onChange={(event) => setText(event.target.value)}
                rows={5}
                lang="de"
                placeholder="Schreibe, was du hörst …"
                className="ds-scroll w-full rounded-lg border border-line-strong bg-surface px-4 py-3 text-body leading-7 text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-meta text-ink-muted">
                  Umlauts and ß matter — they are scored separately.
                </span>
                <Button
                  onClick={() => void submit()}
                  loading={submitting}
                  disabled={!text.trim()}
                >
                  {result ? "Score again" : "Submit transcription"}
                </Button>
              </div>
            </div>

            <aside className="flex flex-col gap-3">
              <div className="rounded-lg border border-line bg-surface px-4 py-3">
                <p className="text-label text-ink-muted uppercase">Source vocabulary</p>
                {exercise.meanings.length > 0 ? (
                  <ul className="mt-2 flex flex-col gap-1 text-meta text-ink-soft">
                    {exercise.meanings.map((meaning) => (
                      <li key={meaning}>{meaning}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-2 text-meta text-ink-muted">No gloss stored.</p>
                )}
              </div>
              <div className="rounded-lg border border-line bg-surface px-4 py-3">
                <p className="text-label text-ink-muted uppercase">Reference</p>
                <p className="mt-2 text-meta text-ink-muted">
                  Hidden until you submit — the goal is to transcribe it from audio alone.
                </p>
              </div>
            </aside>
          </div>

          {/* ------------------------------------------------------ result */}
          {result ? (
            <Section
              title="Evaluation"
              description={result.feedback.summary}
            >
              <div className="flex flex-col gap-4">
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  {SCORE_LABELS.map((item) => (
                    <div
                      key={item.key}
                      className="rounded-lg border border-line bg-panel px-3 py-2.5"
                    >
                      <p className="text-title tabular-nums text-ink">
                        {Math.round((result.comparison[item.key] as number) * 100)}%
                      </p>
                      <p className="mt-0.5 text-[0.6875rem] leading-4 text-ink-muted">
                        {item.label}
                      </p>
                    </div>
                  ))}
                </div>

                <Card padding="md" className="flex flex-col gap-3">
                  <p className="text-label text-ink-muted uppercase">Differences</p>
                  {result.comparison.differences.length === 0 ? (
                    <p className="text-meta text-success">No differences found.</p>
                  ) : (
                    <ul className="flex flex-col gap-2">
                      {result.comparison.differences.slice(0, 40).map((item, index) => (
                        <li
                          key={`${item.kind}-${index}`}
                          className="flex flex-wrap items-baseline gap-2 text-meta"
                        >
                          <Badge tone="neutral">{item.kind.replace(/_/g, " ")}</Badge>
                          <span className="text-ink-soft">{item.explanation}</span>
                          {item.reference ? (
                            <span lang="de" className="text-error line-through">
                              {item.reference}
                            </span>
                          ) : null}
                          {item.actual ? (
                            <span lang="de" className="text-success">
                              {item.actual}
                            </span>
                          ) : null}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>

                <Card padding="md" className="flex flex-col gap-2">
                  <p className="text-label text-ink-muted uppercase">Corrected transcription</p>
                  <p lang="de" className="text-body leading-7 text-ink">
                    {result.comparison.corrected}
                  </p>
                </Card>

                <Card padding="md" className="flex flex-col gap-2">
                  <p className="text-label text-ink-muted uppercase">What to work on</p>
                  <ul className="flex list-disc flex-col gap-1.5 pl-5 text-body text-ink-soft">
                    {result.feedback.tips.map((tip) => (
                      <li key={tip}>{tip}</li>
                    ))}
                  </ul>
                </Card>
              </div>
            </Section>
          ) : null}

          {/* ------------------------------------------------------ history */}
          <Section
            title="Previous dictations"
            description="Reviewed corrections from earlier sessions."
          >
            {history.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-4 py-3 text-meta text-ink-muted">
                No completed dictations yet.
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {history.slice(0, 10).map((item) => (
                  <li
                    key={item.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3"
                  >
                    <Badge tone="neutral">{item.cefrLevel}</Badge>
                    <span className="text-meta tabular-nums text-ink-soft">
                      {item.accuracy === null ? "—" : `${Math.round(item.accuracy * 100)}%`}
                    </span>
                    <span className="text-meta tabular-nums text-ink-muted">
                      spelling{" "}
                      {item.spellingAccuracy === null
                        ? "—"
                        : `${Math.round(item.spellingAccuracy * 100)}%`}
                    </span>
                    <span className="text-meta text-ink-muted">
                      {item.playCount}/{maxPlays} plays
                    </span>
                    <span className="text-meta text-ink-muted">
                      {item.submittedAt
                        ? new Date(item.submittedAt).toLocaleDateString()
                        : ""}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-meta text-ink-soft">
                      {item.correctedText ?? item.submission ?? ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      ) : null}
    </div>
  );
}
