"use client";

import { useEffect, useState } from "react";
import { Button, Callout, Checkbox, Input, Modal } from "@/ui";
import type { SavedWord } from "./VocabularyWordRow";

export interface ListSummary {
  id: string;
  name: string;
  description: string | null;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
}

/** Create or rename a vocabulary list. */
export function ListDialog({
  open,
  mode,
  initial,
  onClose,
  onSubmit,
  saving,
  error,
}: {
  open: boolean;
  mode: "create" | "rename";
  initial?: { id?: string; name: string; description: string | null };
  onClose: () => void;
  onSubmit: (values: { name: string; description: string | null; id?: string }) => void;
  saving: boolean;
  error: string | null;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");

  useEffect(() => {
    if (open) {
      setName(initial?.name ?? "");
      setDescription(initial?.description ?? "");
    }
  }, [open, initial]);

  const canSubmit = name.trim().length > 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "create" ? "New vocabulary list" : "Rename list"}
      description={
        mode === "create"
          ? "Group words by topic — for example A1 Important Words or Travel Vocabulary."
          : "Only the list metadata changes; its words are untouched."
      }
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={() =>
              onSubmit({
                name: name.trim(),
                description: description.trim() || null,
                id: initial?.id,
              })
            }
            loading={saving}
            disabled={!canSubmit}
          >
            {mode === "create" ? "Create list" : "Save changes"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {error ? (
          <Callout tone="error" title="Not saved">
            {error}
          </Callout>
        ) : null}
        <Input
          label="List name"
          value={name}
          autoFocus
          maxLength={80}
          placeholder="e.g. A1 Important Words"
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="list-description"
            className="text-label font-medium text-ink-soft uppercase"
          >
            Description (optional)
          </label>
          <textarea
            id="list-description"
            rows={3}
            maxLength={400}
            value={description}
            placeholder="What is this list for?"
            onChange={(event) => setDescription(event.target.value)}
            className="ds-scroll w-full rounded-md border border-line-strong bg-surface px-3 py-2 text-body text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}

/** Add or remove one word across several lists. */
export function ListMembershipDialog({
  open,
  word,
  lists,
  membership,
  saving,
  error,
  onClose,
  onToggle,
}: {
  open: boolean;
  word: SavedWord | null;
  lists: ListSummary[];
  membership: Map<string, boolean>;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onToggle: (list: ListSummary, next: boolean) => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={word ? `Lists for “${word.german}”` : "Lists"}
      description="A word can belong to any number of lists. Removing it from one list never affects the others."
      size="sm"
      footer={
        <Button variant="secondary" onClick={onClose} disabled={saving}>
          Done
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        {error ? (
          <Callout tone="error" title="Not updated">
            {error}
          </Callout>
        ) : null}

        {lists.length === 0 ? (
          <p className="text-meta text-ink-muted">
            You have no lists yet. Create one from the vocabulary sidebar first.
          </p>
        ) : (
          lists.map((list) => (
            <Checkbox
              key={list.id}
              label={
                <span className="flex flex-col">
                  <span>{list.name}</span>
                  <span className="text-meta text-ink-muted">
                    {list.wordCount} word{list.wordCount === 1 ? "" : "s"}
                  </span>
                </span>
              }
              checked={membership.get(list.id) ?? false}
              disabled={saving}
              onChange={(event) => onToggle(list, event.target.checked)}
            />
          ))
        )}
      </div>
    </Modal>
  );
}
