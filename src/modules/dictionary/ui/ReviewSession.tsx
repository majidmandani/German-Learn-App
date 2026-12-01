"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Eye, Pause, Play } from "lucide-react";
import { Badge, Button, Callout, Card, ProgressBar, Spinner } from "@/ui";
import { cn } from "@/lib/cn";
import { RATING_LABELS, formatInterval, type Grade } from "@/core/srs/fsrs";
import type {
  AnswerResult,
  ReviewCardView,
  SessionSummary,
  SessionView,
} from "@/core/srs/reviewTypes";

const RATING_ORDER: Grade[] = [1, 2, 3, 4] as unknown as Grade[];
const RATING_HINTS: Record<number, string> = {
  1: "Forgot it",
  2: "Struggled",
  3: "Recalled it",
  4: "Instant recall",
};

function FlashcardAudio({ url }: { url: string | null }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!url) {
    return <span className="text-meta text-ink-muted">No recording available</span>;
  }

  return (
    <span className="flex items-center gap-2">
      <audio
        ref={audioRef}
        src={url}
        preload="none"
        onError={() => setFailed(true)}
        onEnded={() => setPlaying(false)}
        className="hidden"
      />
      <Button
        variant="secondary"
        size="sm"
        iconLeft={
          playing ? <Pause className="size-3.5" /> : <Play className="size-3.5" />
        }
        onClick={() => {
          const audio = audioRef.current;
          if (!audio) return;
          if (audio.paused) {
            void audio
              .play()
              .then(() => setPlaying(true))
              .catch(() => setFailed(true));
          } else {
            audio.pause();
            setPlaying(false);
          }
        }}
      >
        {playing ? "Pause" : "Play"}
      </Button>
      {failed ? (
        <span className="text-meta text-error">Recording unavailable</span>
      ) : null}
    </span>
  );
}

/** One flashcard: front → reveal → rate → next, then a session summary. */
export function ReviewSession({
  initial,
  onExit,
}: {
  initial: SessionView;
  onExit: () => void;
}) {
  const [view, setView] = useState<SessionView>(initial);
  const [revealed, setRevealed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [nextHint, setNextHint] = useState<string | null>(null);
  const [ratingCounts, setRatingCounts] = useState<Record<number, number>>({});
  const revealedAt = useRef<number | null>(null);

  const card = view.card;
  const total = view.session.total;
  const position = view.session.position;

  useEffect(() => {
    setRevealed(false);
    setNextHint(null);
    setError(null);
    revealedAt.current = null;
  }, [card?.flashcardId]);

  const reveal = useCallback(() => {
    if (!card || revealed) return;
    setRevealed(true);
    revealedAt.current = Date.now();
  }, [card, revealed]);

  const rate = useCallback(
    async (rating: number) => {
      if (!card || !revealed || submitting) return;
      setSubmitting(true);
      setError(null);
      try {
        const response = await fetch("/api/review/sessions/answer", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: view.session.id,
            cardId: card.flashcardId,
            rating,
            durationMs: revealedAt.current ? Date.now() - revealedAt.current : null,
          }),
        });
        if (response.status === 409) {
          // Someone (or a double click) already answered this card — resync.
          const resync = await fetch(
            `/api/review/sessions?id=${encodeURIComponent(view.session.id)}`,
          );
          if (resync.ok) setView((await resync.json()) as SessionView);
          return;
        }
        if (!response.ok) throw new Error("answer failed");

        const data = (await response.json()) as AnswerResult;
        setRatingCounts((current) => ({
          ...current,
          [rating]: (current[rating] ?? 0) + 1,
        }));
        setNextHint(`Next review ${data.nextIntervalLabel}`);
        setView({
          session: data.session,
          card: data.card,
          completed: data.completed,
        });
      } catch {
        setError("Your rating could not be saved. Please try again.");
      } finally {
        setSubmitting(false);
      }
    },
    [card, revealed, submitting, view.session.id],
  );

  // Keyboard: Space/Enter reveals, 1–4 rate once revealed.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;

      if (!revealed && (event.code === "Space" || event.key === "Enter")) {
        event.preventDefault();
        reveal();
        return;
      }
      if (revealed && ["1", "2", "3", "4"].includes(event.key)) {
        event.preventDefault();
        void rate(Number(event.key));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [revealed, reveal, rate]);

  const exit = useCallback(async () => {
    try {
      await fetch("/api/review/sessions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: view.session.id }),
      });
    } catch {
      /* reviews already submitted are stored regardless */
    }
    onExit();
  }, [view.session.id, onExit]);

  const previewByRating = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of card?.preview ?? []) {
      map.set(item.rating, item.days <= 0 ? "today" : item.days === 1 ? "1 day" : `${item.days} days`);
    }
    return map;
  }, [card]);

  /* ------------------------------------------------------------ summary */
  if (view.completed || !card) {
    const reviewed = view.session.reviewedCount;
    return (
      <Card padding="lg" className="flex flex-col gap-5">
        <div>
          <p className="text-label text-ink-muted uppercase">Session complete</p>
          <h2 className="mt-2 text-title text-ink">
            {reviewed} card{reviewed === 1 ? "" : "s"} reviewed
          </h2>
          <p className="mt-1 text-meta text-ink-muted">
            {view.session.source === "entry"
              ? "Single-word review"
              : `Source: ${view.session.source}`}
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          {RATING_ORDER.map((rating) => (
            <div
              key={rating}
              className="rounded-lg border border-line bg-surface px-3 py-3 text-center"
            >
              <p className="text-title tabular-nums text-ink">
                {ratingCounts[rating] ?? 0}
              </p>
              <p className="text-meta text-ink-muted">{RATING_LABELS[rating]}</p>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={onExit}>Back to review home</Button>
        </div>
      </Card>
    );
  }

  /* ------------------------------------------------------------- card */
  const progress = total > 0 ? (position / total) * 100 : 0;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button
          variant="text"
          size="sm"
          onClick={() => void exit()}
          iconLeft={<ArrowLeft className="size-4" strokeWidth={2} />}
        >
          Exit session
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-meta tabular-nums text-ink-muted">
            Card {Math.min(position + 1, total)} of {total}
          </span>
          <Badge tone="neutral">{card.stateLabel}</Badge>
          <span className="text-meta tabular-nums text-ink-muted">
            {total - position} remaining
          </span>
        </div>
      </div>

      <ProgressBar value={progress} label="Session progress" showValue />

      {error ? (
        <Callout tone="error" title="Rating not saved" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}
      {nextHint && !revealed ? null : nextHint ? (
        <p className="text-meta text-accent">{nextHint}</p>
      ) : null}

      <Card
        padding="lg"
        className={cn(
          "flex min-h-64 flex-col gap-5",
          "transition-colors duration-[var(--duration-base)]",
        )}
      >
        <div key={revealed ? "back" : "front"} className="ds-fade-in flex flex-col gap-5">
          {/* ------------------------------------------------ front */}
          {!revealed ? (
            <div className="flex flex-col items-center gap-4 py-6 text-center">
              <div className="flex flex-wrap items-baseline justify-center gap-3">
                {card.article ? (
                  <span lang="de" className="text-title font-medium text-accent-secondary">
                    {card.article}
                  </span>
                ) : null}
                <h2 lang="de" className="text-[2.25rem] leading-tight font-semibold text-ink">
                  {card.german}
                </h2>
              </div>

              {card.ipa ? (
                <p className="font-phonetic text-ipa text-ink-muted">/{card.ipa}/</p>
              ) : null}

              <div className="flex flex-wrap items-center justify-center gap-3">
                <FlashcardAudio url={card.audioUrl} />
              </div>

              <p className="text-meta text-ink-muted">
                Recall the English meaning, then reveal the answer.
              </p>

              <Button
                onClick={reveal}
                iconLeft={<Eye className="size-4" strokeWidth={2} />}
                autoFocus
              >
                Show answer
              </Button>
              <p className="text-[0.6875rem] text-ink-muted">Space or Enter</p>
            </div>
          ) : (
            /* ------------------------------------------- back */
            <div className="flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  {card.article ? (
                    <span lang="de" className="text-heading font-medium text-accent-secondary">
                      {card.article}
                    </span>
                  ) : null}
                  <h2 lang="de" className="text-title font-semibold text-ink">
                    {card.german}
                  </h2>
                  {card.ipa ? (
                    <span className="font-phonetic text-ipa text-ink-muted">/{card.ipa}/</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {card.wordType ? <Badge tone="info">{card.wordType}</Badge> : null}
                  <FlashcardAudio url={card.audioUrl} />
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <p className="text-label text-ink-muted uppercase">Meaning</p>
                {card.meanings.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {card.meanings.map((meaning, index) => (
                      <li key={`${meaning}-${index}`} className="flex gap-2 text-body text-ink">
                        <span className="text-ink-muted">{index + 1}.</span>
                        <span>{meaning}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-meta text-ink-muted">No English meaning stored.</p>
                )}
              </div>

              {card.grammar.plural || card.grammar.auxiliary || card.grammar.pastParticiple ? (
                <div className="flex flex-col gap-2 border-t border-line pt-4">
                  <p className="text-label text-ink-muted uppercase">Grammar</p>
                  <div className="flex flex-wrap gap-2">
                    {card.grammar.plural ? (
                      <Badge tone="neutral">
                        <span className="text-ink-muted">Plural</span>
                        <span lang="de" className="text-ink-soft">
                          {card.grammar.plural}
                        </span>
                      </Badge>
                    ) : null}
                    {card.grammar.auxiliary || card.grammar.pastParticiple ? (
                      <Badge tone="neutral">
                        <span className="text-ink-muted">Participle</span>
                        <span lang="de" className="text-ink-soft">
                          {[card.grammar.auxiliary, card.grammar.pastParticiple]
                            .filter(Boolean)
                            .join(" ")}
                        </span>
                      </Badge>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {card.example ? (
                <div className="flex flex-col gap-1.5 border-t border-line pt-4">
                  <p className="text-label text-ink-muted uppercase">Example</p>
                  <p lang="de" className="text-body text-ink">
                    {card.example.german}
                  </p>
                  {card.example.english ? (
                    <p className="text-meta text-ink-muted">{card.example.english}</p>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col gap-3 border-t border-line pt-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-label text-ink-muted uppercase">How well did you recall it?</p>
                  <p className="text-meta text-ink-muted">
                    {card.lastReviewAt
                      ? `Last reviewed ${new Date(card.lastReviewAt).toLocaleDateString()}`
                      : "First review"}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {RATING_ORDER.map((rating) => (
                    <button
                      key={rating}
                      type="button"
                      disabled={submitting}
                      onClick={() => void rate(rating)}
                      className={cn(
                        "flex flex-col items-center gap-0.5 rounded-lg border px-2 py-3",
                        "transition-colors duration-[var(--duration-fast)]",
                        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                        "disabled:cursor-not-allowed disabled:opacity-60",
                        rating === 1
                          ? "border-error/45 bg-error/10 text-error hover:bg-error/20"
                          : rating === 2
                            ? "border-warning/45 bg-warning/10 text-warning hover:bg-warning/20"
                            : rating === 4
                              ? "border-accent/45 bg-accent/10 text-accent hover:bg-accent/20"
                              : "border-line bg-surface text-ink hover:bg-surface-hover",
                      )}
                    >
                      <span className="text-button font-medium">
                        {RATING_LABELS[rating]}
                      </span>
                      <span className="text-[0.6875rem] opacity-80">
                        {RATING_HINTS[rating]}
                      </span>
                      <span className="text-[0.6875rem] tabular-nums opacity-70">
                        {previewByRating.get(rating) ?? "—"}
                      </span>
                    </button>
                  ))}
                </div>
                <p className="text-[0.6875rem] text-ink-muted">
                  Keys 1–4. FSRS schedules the next review from the interval shown.
                </p>
              </div>
            </div>
          )}
        </div>
      </Card>

      {submitting ? (
        <div className="flex items-center gap-2 text-meta text-ink-muted">
          <Spinner size="sm" />
          Saving review…
        </div>
      ) : null}
    </div>
  );
}

export { formatInterval };
