"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, BookMarked, NotebookPen, Star } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  Card,
  EmptyState,
  ExampleSentence,
  IpaDisplay,
  Section,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import type { DictionaryEntryDetail } from "@/dictionary/entryTypes";
import { POS_LABELS } from "./SearchResultCard";
import { EntryGrammar } from "./EntryGrammar";
import { EntryRelations } from "./EntryRelations";

const GENDER_LABELS: Record<string, string> = {
  m: "masculine",
  f: "feminine",
  n: "neuter",
  c: "common",
};

/** Audio control backed by the source's own recording (Wikimedia Commons). */
function EntryAudio({ url, attribution }: { url: string | null; attribution: string | null }) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<"idle" | "playing" | "error">("idle");
  /** Prepared for future slow playback; no speed UI is exposed yet. */
  const playbackRate = 1;

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  if (!url) {
    return (
      <p className="text-meta text-ink-muted">
        No audio recording is available for this entry in the source dataset.
      </p>
    );
  }

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      void audio.play().catch(() => setState("error"));
    } else {
      audio.pause();
      setState("idle");
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-3">
      <audio
        ref={audioRef}
        src={url}
        preload="none"
        onPlaying={() => setState("playing")}
        onEnded={() => setState("idle")}
        onPause={() => setState("idle")}
        onError={() => setState("error")}
        className="hidden"
      />
      <Button
        variant="secondary"
        size="sm"
        onClick={toggle}
        iconLeft={state === "playing" ? <PauseIcon /> : <PlayIcon />}
      >
        {state === "playing" ? "Pause" : "Play pronunciation"}
      </Button>

      {state === "error" ? (
        <span className="text-meta text-error">
          The recording could not be loaded (it is hosted externally).
        </span>
      ) : attribution ? (
        <span className="text-meta text-ink-muted">Recording: {attribution}</span>
      ) : null}
    </div>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
      <path d="M8 5.14v13.72a1 1 0 0 0 1.5.86l11-6.86a1 1 0 0 0 0-1.72l-11-6.86A1 1 0 0 0 8 5.14Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-3.5" fill="currentColor" aria-hidden>
      <path d="M7 5h3v14H7zM14 5h3v14h-3z" />
    </svg>
  );
}

export interface DictionaryEntryViewProps {
  entryId: string;
  /** The text the user searched, shown when it differs from the headword. */
  searchedForm?: string;
  onBack: () => void;
  onOpenEntry: (entryId: string) => void;
  /** Starts a single-word review session for this entry. */
  onReview?: (entryId: string) => void;
}

export function DictionaryEntryView({
  entryId,
  searchedForm,
  onBack,
  onOpenEntry,
  onReview,
}: DictionaryEntryViewProps) {
  const [entry, setEntry] = useState<DictionaryEntryDetail | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "missing" | "error">("loading");
  const [learner, setLearner] = useState<DictionaryEntryDetail["learner"] | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setActionError(null);
    setNotesOpen(false);

    fetch(`/api/dictionary/entry?id=${encodeURIComponent(entryId)}`)
      .then(async (response) => {
        if (response.status === 404) return { missing: true as const };
        if (!response.ok) throw new Error(`request failed (${response.status})`);
        const data = (await response.json()) as { entry: DictionaryEntryDetail };
        return { entry: data.entry };
      })
      .then((result) => {
        if (cancelled) return;
        if ("missing" in result) {
          setStatus("missing");
          return;
        }
        setEntry(result.entry);
        setLearner(result.entry.learner);
        setNotesDraft(result.entry.learner.notes ?? "");
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [entryId]);

  const patch = useCallback(
    async (payload: { favorite?: boolean; notes?: string | null; addToVocabulary?: boolean }) => {
      setSaving(true);
      setActionError(null);
      try {
        const response = await fetch("/api/dictionary/entry", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ entryId, ...payload }),
        });
        if (!response.ok) throw new Error("update failed");
        const data = (await response.json()) as {
          learner: DictionaryEntryDetail["learner"];
        };
        setLearner(data.learner);
      } catch {
        setActionError("Could not save your change. Please try again.");
      } finally {
        setSaving(false);
      }
    },
    [entryId],
  );

  if (status === "loading") {
    return (
      <div className="flex items-center gap-3 py-10 text-meta text-ink-muted">
        <Spinner size="sm" />
        Loading entry…
      </div>
    );
  }

  if (status === "missing") {
    return (
      <div className="flex flex-col gap-4">
        <BackButton onClick={onBack} />
        <EmptyState
          title="This entry is no longer available"
          description="The dictionary row was removed or the link is out of date. Your search results are still here."
          action={
            <Button variant="secondary" onClick={onBack}>
              Back to results
            </Button>
          }
        />
      </div>
    );
  }

  if (status === "error" || !entry) {
    return (
      <div className="flex flex-col gap-4">
        <BackButton onClick={onBack} />
        <Callout tone="error" title="Entry could not be loaded">
          The dictionary data could not be read. Go back to your results and try again.
        </Callout>
        <div>
          <Button variant="secondary" onClick={onBack}>
            Back to results
          </Button>
        </div>
      </div>
    );
  }

  const isInflected = !!searchedForm && searchedForm.toLocaleLowerCase("de") !== entry.headword.toLocaleLowerCase("de");
  const usageLabels = Array.from(
    new Set(entry.senses.map((sense) => sense.usageLabel).filter((label): label is string => !!label)),
  );
  const posLabel = entry.partOfSpeech ? (POS_LABELS[entry.partOfSpeech] ?? entry.partOfSpeech) : null;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <BackButton onClick={onBack} />
        {isInflected ? (
          <p className="text-meta text-ink-muted">
            Searched form{" "}
            <span lang="de" className="text-ink-soft">
              “{searchedForm}”
            </span>
          </p>
        ) : null}
      </div>

      {/* ------------------------------------------------------- word header */}
      <Card padding="lg" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-3">
              {entry.article ? (
                <span lang="de" className="text-title font-medium text-accent-secondary">
                  {entry.article}
                </span>
              ) : null}
              <h1 lang="de" className="text-display break-words text-ink">
                {entry.headword}
              </h1>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {posLabel ? <Badge tone="info">{posLabel}</Badge> : null}
              {entry.cefrLevel ? <Badge tone="accent">{entry.cefrLevel}</Badge> : null}
              {entry.gender ? (
                <Badge tone="neutral">{GENDER_LABELS[entry.gender] ?? entry.gender}</Badge>
              ) : null}
              {entry.ipa ? <IpaDisplay ipa={entry.ipa} tone="soft" /> : null}
              {entry.syllables ? (
                <span className="text-meta text-ink-muted">
                  Syllables:{" "}
                  <span lang="de" className="text-ink-soft">
                    {entry.syllables}
                  </span>
                </span>
              ) : null}
              {entry.stress ? (
                <span className="text-meta text-ink-muted">Stress: {entry.stress}</span>
              ) : null}
            </div>

            {isInflected ? (
              <p className="mt-3 text-meta text-ink-muted">
                Base form of{" "}
                <span lang="de" className="text-ink-soft">
                  “{searchedForm}”
                </span>
                .
              </p>
            ) : null}
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              variant={learner?.favorite ? "primary" : "secondary"}
              size="sm"
              loading={saving}
              iconLeft={<Star className={cn("size-4", learner?.favorite && "fill-current")} strokeWidth={1.9} />}
              onClick={() => void patch({ favorite: !learner?.favorite, addToVocabulary: true })}
            >
              {learner?.favorite ? "Favourited" : "Favourite"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={learner?.inVocabulary}
              loading={saving}
              iconLeft={<BookMarked className="size-4" strokeWidth={1.9} />}
              onClick={() => void patch({ addToVocabulary: true })}
            >
              {learner?.inVocabulary ? "In your vocabulary" : "Add to vocabulary"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              iconLeft={<NotebookPen className="size-4" strokeWidth={1.9} />}
              onClick={() => setNotesOpen((value) => !value)}
            >
              {learner?.notes ? "Edit notes" : "Add note"}
            </Button>
            {onReview && learner?.inVocabulary ? (
              <Button
                variant="primary"
                size="sm"
                iconLeft={<BrainIcon />}
                onClick={() => onReview(entry.id)}
              >
                Review this word
              </Button>
            ) : null}
          </div>
        </div>

        {actionError ? (
          <Callout tone="error" title="Not saved" onDismiss={() => setActionError(null)}>
            {actionError}
          </Callout>
        ) : null}

        {notesOpen ? (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <label htmlFor="entry-notes" className="text-label text-ink-soft uppercase">
              Personal note
            </label>
            <textarea
              id="entry-notes"
              value={notesDraft}
              onChange={(event) => setNotesDraft(event.target.value)}
              rows={3}
              placeholder="Your own reminder for this word — stored in your vocabulary, not in the dictionary."
              className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                loading={saving}
                onClick={async () => {
                  await patch({ notes: notesDraft.trim() || null });
                  setNotesOpen(false);
                }}
              >
                Save note
              </Button>
              <Button size="sm" variant="text" onClick={() => setNotesOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : learner?.notes ? (
          <p className="border-t border-line pt-4 text-meta text-ink-soft">
            <span className="text-ink-muted">Your note: </span>
            {learner.notes}
          </p>
        ) : null}
      </Card>

      {/* ------------------------------------------------------ pronunciation */}
      <Section title="Pronunciation">
        <Card padding="md" className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-4">
            {entry.ipa ? (
              <span className="text-body text-ink">
                <span className="text-ink-muted">IPA </span>
                <IpaDisplay ipa={entry.ipa} tone="soft" />
              </span>
            ) : (
              <span className="text-meta text-ink-muted">
                No IPA transcription is recorded for this entry.
              </span>
            )}
            {entry.syllables ? (
              <span className="text-body text-ink">
                <span className="text-ink-muted">Syllables </span>
                <span lang="de">{entry.syllables}</span>
              </span>
            ) : null}
          </div>
          <EntryAudio url={entry.audioUrl} attribution={entry.audioAttribution} />
        </Card>
      </Section>

      {/* ----------------------------------------------------------- meanings */}
      <Section
        title="Meanings & translations"
        description={`${entry.senses.length} ${entry.senses.length === 1 ? "sense" : "senses"} recorded in the source.`}
      >
        <Card padding="md" className="flex flex-col gap-5">
          {entry.senses.length === 0 ? (
            <p className="text-meta text-ink-muted">
              This entry has no recorded sense in the source dictionary.
            </p>
          ) : (
            entry.senses.map((sense, index) => (
              <article key={sense.id} className="flex flex-col gap-2 border-t border-line pt-4 first:border-0 first:pt-0">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-meta font-medium tabular-nums text-accent">
                    {index + 1}.
                  </span>
                  <p className="text-body text-ink">
                    {sense.definition ?? "No gloss recorded."}
                  </p>
                  {sense.usageLabel ? <Badge tone="warning">{sense.usageLabel}</Badge> : null}
                </div>

                {sense.translations.length > 0 ? (
                  <div className="flex flex-wrap items-baseline gap-2 pl-6">
                    <span className="text-label text-ink-muted uppercase">English</span>
                    <p className="text-body text-ink-soft">
                      {sense.translations.join(" · ")}
                    </p>
                  </div>
                ) : (
                  <p className="pl-6 text-meta text-ink-muted">
                    No English translation recorded for this sense.
                  </p>
                )}

                {sense.examples.length > 0 ? (
                  <div className="flex flex-col gap-2 pl-6">
                    <span className="text-label text-ink-muted uppercase">Examples</span>
                    {sense.examples.map((example) => (
                      <ExampleSentence
                        key={example.id}
                        source={example.german}
                        translation={example.english ?? undefined}
                        highlight={entry.headword}
                      />
                    ))}
                  </div>
                ) : null}
              </article>
            ))
          )}
        </Card>
      </Section>

      {/* -------------------------------------------------------------- usage */}
      {usageLabels.length > 0 ? (
        <Section title="Usage & register">
          <Card padding="md" className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              {usageLabels.map((label) => (
                <Badge key={label} tone="warning" size="md">
                  {label}
                </Badge>
              ))}
            </div>
            <p className="text-meta text-ink-muted">
              Register and regional labels are taken from the source entry. Collocations,
              government prepositions and common mistakes are not part of this dataset.
            </p>
          </Card>
        </Section>
      ) : null}

      <EntryGrammar entry={entry} />

      <EntryRelations relations={entry.relations} onOpen={onOpenEntry} />

      {entry.source ? (
        <p className="border-t border-line pt-4 text-meta leading-5 text-ink-muted">
          Source: {entry.source.name} · {entry.source.license}. {entry.source.attribution}
          {entry.source.url ? (
            <>
              {" "}
              <a
                href={entry.source.url}
                target="_blank"
                rel="noreferrer noopener"
                className="underline decoration-line underline-offset-2 hover:text-ink-soft"
              >
                Dataset
              </a>
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function BrainIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9.5 3A2.5 2.5 0 0 0 7 5.5v.2A2.5 2.5 0 0 0 5 8v.3A2.5 2.5 0 0 0 4 13a2.5 2.5 0 0 0 2 2.45V17a2 2 0 0 0 2 2h1" />
      <path d="M14.5 3A2.5 2.5 0 0 1 17 5.5v.2A2.5 2.5 0 0 1 19 8v.3A2.5 2.5 0 0 1 20 13a2.5 2.5 0 0 1-2 2.45V17a2 2 0 0 1-2 2h-1" />
      <path d="M12 3v18" />
    </svg>
  );
}

function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="text"
      size="sm"
      onClick={onClick}
      iconLeft={<ArrowLeft className="size-4" strokeWidth={2} />}
    >
      Back to results
    </Button>
  );
}


