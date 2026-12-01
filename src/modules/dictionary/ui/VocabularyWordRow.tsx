"use client";

import { NotebookPen, Star, Trash2 } from "lucide-react";
import { Badge, IconButton, Select } from "@/ui";
import { cn } from "@/lib/cn";
import { POS_LABELS } from "./SearchResultCard";

export interface SavedWord {
  id: string;
  entryId: string | null;
  german: string;
  article: string | null;
  wordType: string | null;
  plural: string | null;
  ipa: string | null;
  favorite: boolean;
  notes: string | null;
  learningStatus: string;
  createdAt: string;
  updatedAt: string;
  english: string | null;
  listIds: string[];
  listCount: number;
}

export const STATUS_OPTIONS = [
  { value: "new", label: "New" },
  { value: "learning", label: "Learning" },
  { value: "difficult", label: "Difficult" },
  { value: "mastered", label: "Mastered" },
];

const STATUS_TONE: Record<string, "neutral" | "accent" | "warning" | "success"> = {
  new: "neutral",
  learning: "accent",
  difficult: "warning",
  mastered: "success",
};

export interface VocabularyWordRowProps {
  word: SavedWord;
  /** Present when the row is shown inside a list, so it can be removed. */
  onOpen: (word: SavedWord) => void;
  onToggleFavorite: (word: SavedWord) => void;
  onStatusChange: (word: SavedWord, status: string) => void;
  onManageLists: (word: SavedWord) => void;
  onRemoveFromList?: (word: SavedWord) => void;
}

/** One saved word in the vocabulary manager. */
export function VocabularyWordRow({
  word,
  onOpen,
  onToggleFavorite,
  onStatusChange,
  onManageLists,
  onRemoveFromList,
}: VocabularyWordRowProps) {
  const posLabel = word.wordType ? (POS_LABELS[word.wordType] ?? word.wordType) : null;

  return (
    <article className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-lg border border-line bg-panel px-4 py-3 transition-colors duration-[var(--duration-fast)] hover:border-surface-hover">
      <button
        type="button"
        onClick={() => onOpen(word)}
        className="min-w-0 flex-1 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <span className="flex flex-wrap items-baseline gap-2">
          {word.article ? (
            <span lang="de" className="text-meta font-medium text-accent-secondary">
              {word.article}
            </span>
          ) : null}
          <span lang="de" className="text-vocab font-medium text-ink">
            {word.german}
          </span>
          {posLabel ? <Badge tone="info">{posLabel}</Badge> : null}
        </span>
        <span className="mt-1 block truncate text-meta text-ink-muted">
          {word.english ?? "No English meaning stored"}
        </span>
      </button>

      <div className="flex shrink-0 flex-wrap items-center gap-2">
        {word.notes ? (
          <span title={word.notes} className="text-ink-muted">
            <NotebookPen className="size-4" strokeWidth={1.8} aria-hidden />
            <span className="sr-only">Has a personal note</span>
          </span>
        ) : null}

        {word.listCount > 0 ? (
          <Badge tone="neutral">
            {word.listCount} list{word.listCount === 1 ? "" : "s"}
          </Badge>
        ) : null}

        <div className="w-[132px]">
          <Select
            aria-label={`Learning status for ${word.german}`}
            fieldSize="sm"
            value={word.learningStatus}
            onChange={(event) => onStatusChange(word, event.target.value)}
            options={STATUS_OPTIONS}
          />
        </div>

        <span
          className={cn(
            "rounded-sm border px-1.5 py-0.5 text-[0.6875rem] font-medium",
            STATUS_TONE[word.learningStatus] === "success"
              ? "border-success/35 bg-success/12 text-success"
              : STATUS_TONE[word.learningStatus] === "warning"
                ? "border-warning/35 bg-warning/12 text-warning"
                : STATUS_TONE[word.learningStatus] === "accent"
                  ? "border-accent/35 bg-accent/12 text-accent"
                  : "border-line bg-surface text-ink-muted",
          )}
        >
          {STATUS_OPTIONS.find((option) => option.value === word.learningStatus)?.label ??
            word.learningStatus}
        </span>

        <IconButton
          icon={
            <Star
              className={cn("size-4", word.favorite && "fill-current")}
              strokeWidth={1.9}
            />
          }
          label={word.favorite ? "Remove from favourites" : "Add to favourites"}
          onClick={() => onToggleFavorite(word)}
        />
        <IconButton
          icon={<LayersIcon />}
          label="Add to or remove from lists"
          onClick={() => onManageLists(word)}
        />
        {onRemoveFromList ? (
          <IconButton
            icon={<Trash2 className="size-4" strokeWidth={1.9} />}
            label="Remove from this list"
            onClick={() => onRemoveFromList(word)}
          />
        ) : null}
      </div>
    </article>
  );
}

function LayersIcon() {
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
      <path d="M12 3 3 8l9 5 9-5-9-5Z" />
      <path d="m3 13 9 5 9-5" />
    </svg>
  );
}
