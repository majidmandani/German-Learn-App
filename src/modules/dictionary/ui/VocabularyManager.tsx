"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Search, Trash2 } from "lucide-react";
import {
  Button,
  Callout,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Input,
  Select,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import { DictionaryEntryView } from "./DictionaryEntryView";
import {
  ListDialog,
  ListMembershipDialog,
  type ListSummary,
} from "./VocabularyDialogs";
import { VocabularyWordRow, type SavedWord } from "./VocabularyWordRow";

type Scope = "favorites" | "all" | "difficult" | "mastered" | "list";

const VIEWS: Array<{ value: Exclude<Scope, "list">; label: string; hint: string }> = [
  { value: "favorites", label: "Favourites", hint: "Words you starred" },
  { value: "all", label: "All saved", hint: "Every saved word" },
  { value: "difficult", label: "Difficult", hint: "Marked as difficult" },
  { value: "mastered", label: "Mastered", hint: "Marked as mastered" },
];

const SORT_OPTIONS = [
  { value: "recent", label: "Recently updated" },
  { value: "alphabetical", label: "A – Z" },
  { value: "oldest", label: "Recently added" },
  { value: "status", label: "Learning status" },
];

const EMPTY_COPY: Record<Exclude<Scope, "list">, { title: string; description: string }> = {
  favorites: {
    title: "No favourites yet",
    description:
      "Open a dictionary entry and choose Favourite to keep a word here for quick access.",
  },
  all: {
    title: "No saved vocabulary yet",
    description:
      "Save words from the dictionary — they will appear here with their meaning, status and notes.",
  },
  difficult: {
    title: "Nothing marked difficult yet",
    description:
      "Change a word's status to Difficult from this list or from its dictionary entry.",
  },
  mastered: {
    title: "Nothing marked mastered yet",
    description:
      "Change a word's status to Mastered once you no longer need to look it up.",
  },
};

interface ListDialogState {
  open: boolean;
  mode: "create" | "rename";
  initial?: { id?: string; name: string; description: string | null };
}

/**
 * Vocabulary management area: favourites, custom lists, all saved words and
 * the difficult / mastered filters. Reads and writes only through the
 * vocabulary APIs — it never touches dictionary rows.
 */
export function VocabularyManager() {
  const [scope, setScope] = useState<Scope>("favorites");
  const [listId, setListId] = useState<string | null>(null);
  const [lists, setLists] = useState<ListSummary[]>([]);

  const [items, setItems] = useState<SavedWord[]>([]);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [sort, setSort] = useState("recent");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);

  const [listDialog, setListDialog] = useState<ListDialogState>({ open: false, mode: "create" });
  const [savingList, setSavingList] = useState(false);
  const [listError, setListError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<ListSummary | null>(null);

  const [membershipWord, setMembershipWord] = useState<SavedWord | null>(null);
  const [membership, setMembership] = useState<Map<string, boolean>>(new Map());
  const [membershipBusy, setMembershipBusy] = useState(false);
  const [membershipError, setMembershipError] = useState<string | null>(null);

  const [rowError, setRowError] = useState<string | null>(null);

  /* ------------------------------------------------------------- data load */

  const loadLists = useCallback(async () => {
    try {
      const response = await fetch("/api/vocabulary/lists");
      if (!response.ok) throw new Error("lists failed");
      const data = (await response.json()) as { lists: ListSummary[] };
      setLists(data.lists);
    } catch {
      /* list rail is non-critical; the words still load */
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 250);
    return () => clearTimeout(timer);
  }, [search]);

  const loadWords = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        scope,
        sort,
        search: debouncedSearch,
        limit: "100",
      });
      if (scope === "list" && listId) params.set("listId", listId);

      const response = await fetch(`/api/vocabulary?${params.toString()}`);
      if (!response.ok) throw new Error("vocabulary failed");
      const data = (await response.json()) as { items: SavedWord[]; total: number };
      setItems(data.items);
      setTotal(data.total);
    } catch {
      setError("Your vocabulary could not be loaded. Please try again.");
      setItems([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [scope, listId, sort, debouncedSearch]);

  useEffect(() => {
    void loadWords();
  }, [loadWords]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  /* ------------------------------------------------------------- mutations */

  const patchWord = useCallback(
    async (word: SavedWord, payload: Record<string, unknown>) => {
      setRowError(null);
      const previous = items;
      setItems((current) =>
        current.map((row) => (row.id === word.id ? { ...row, ...payload } : row)),
      );
      try {
        const response = await fetch("/api/vocabulary", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: word.id, ...payload }),
        });
        if (!response.ok) throw new Error("update failed");
        if (payload.favorite !== undefined || payload.learningStatus !== undefined) {
          await loadLists();
        }
      } catch {
        setItems(previous);
        setRowError("The change could not be saved. It has been rolled back.");
      }
    },
    [items, loadLists],
  );

  const openEntry = useCallback(async (word: SavedWord) => {
    setEntryError(null);
    if (word.entryId) {
      setSelectedEntryId(word.entryId);
      return;
    }
    // Legacy rows have no entry link — resolve by exact headword instead of
    // failing, and report clearly when the dictionary no longer has the word.
    try {
      const response = await fetch(
        `/api/dictionary/search?q=${encodeURIComponent(word.german)}&limit=20`,
      );
      const data = (await response.json()) as {
        results: Array<{ entryId: string; headword: string }>;
      };
      const exact = data.results.find(
        (result) => result.headword.toLocaleLowerCase("de") === word.german.toLocaleLowerCase("de"),
      );
      if (exact) setSelectedEntryId(exact.entryId);
      else setEntryError(`No dictionary entry is available for “${word.german}”.`);
    } catch {
      setEntryError("The dictionary entry could not be opened.");
    }
  }, []);

  /* ----------------------------------------------------------------- lists */

  const submitList = useCallback(
    async (values: { name: string; description: string | null; id?: string }) => {
      setSavingList(true);
      setListError(null);
      try {
        const response = await fetch("/api/vocabulary/lists", {
          method: values.id ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(values),
        });
        if (!response.ok) {
          const data = (await response.json()) as { error?: string };
          throw new Error(data.error ?? "save failed");
        }
        setListDialog({ open: false, mode: "create" });
        await loadLists();
      } catch (err) {
        setListError(err instanceof Error ? err.message : "Could not save the list.");
      } finally {
        setSavingList(false);
      }
    },
    [loadLists],
  );

  const deleteList = useCallback(async () => {
    if (!confirmDelete) return;
    try {
      const response = await fetch(`/api/vocabulary/lists?id=${confirmDelete.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error("delete failed");
      setConfirmDelete(null);
      if (listId === confirmDelete.id) {
        setListId(null);
        setScope("all");
      }
      await loadLists();
      await loadWords();
    } catch {
      setRowError("The list could not be deleted.");
      setConfirmDelete(null);
    }
  }, [confirmDelete, listId, loadLists, loadWords]);

  const openMembership = useCallback(
    async (word: SavedWord) => {
      setMembershipWord(word);
      setMembershipError(null);
      setMembership(new Map(word.listIds.map((id) => [id, true])));
      await loadLists();
    },
    [loadLists],
  );

  const toggleMembership = useCallback(
    async (list: ListSummary, next: boolean) => {
      if (!membershipWord) return;
      setMembershipBusy(true);
      setMembershipError(null);
      setMembership((current) => new Map(current).set(list.id, next));
      try {
        if (next) {
          const response = await fetch("/api/vocabulary/lists/items", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              listId: list.id,
              entryId: membershipWord.entryId,
              german: membershipWord.german,
              article: membershipWord.article,
              wordType: membershipWord.wordType,
              plural: membershipWord.plural,
              ipa: membershipWord.ipa,
            }),
          });
          if (!response.ok) throw new Error("add failed");
        } else {
          const response = await fetch(
            `/api/vocabulary/lists/items?listId=${list.id}&vocabularyId=${membershipWord.id}`,
            { method: "DELETE" },
          );
          if (!response.ok) throw new Error("remove failed");
        }
        await loadLists();
        await loadWords();
      } catch {
        setMembership((current) => new Map(current).set(list.id, !next));
        setMembershipError("The list membership could not be updated.");
      } finally {
        setMembershipBusy(false);
      }
    },
    [membershipWord, loadLists, loadWords],
  );

  const selectList = (list: ListSummary) => {
    setScope("list");
    setListId(list.id);
    setSelectedEntryId(null);
  };

  const selectView = (next: Exclude<Scope, "list">) => {
    setScope(next);
    setListId(null);
    setSelectedEntryId(null);
  };

  /* ----------------------------------------------------------------- views */

  if (selectedEntryId || entryError) {
    return (
      <div className="flex flex-col gap-4">
        {entryError ? (
          <>
            <Button
              variant="text"
              size="sm"
              onClick={() => setEntryError(null)}
              iconLeft={<ArrowLeftIcon />}
            >
              Back to vocabulary
            </Button>
            <Callout tone="warning" title="Entry unavailable">
              {entryError}
            </Callout>
          </>
        ) : (
          <DictionaryEntryView
            entryId={selectedEntryId as string}
            onBack={() => setSelectedEntryId(null)}
            onOpenEntry={(id) => setSelectedEntryId(id)}
          />
        )}
      </div>
    );
  }

  const activeList = scope === "list" ? lists.find((list) => list.id === listId) ?? null : null;
  const title = activeList
    ? activeList.name
    : (VIEWS.find((view) => view.value === scope)?.label ?? "Vocabulary");
  const emptyCopy = activeList
    ? {
        title: "This list is empty",
        description:
          "Use the list button on any saved word to add it here. Words can belong to several lists at once.",
      }
    : EMPTY_COPY[scope as Exclude<Scope, "list">];

  return (
    <div className="flex flex-col gap-5">
      {rowError ? (
        <Callout tone="error" title="Not saved" onDismiss={() => setRowError(null)}>
          {rowError}
        </Callout>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[236px_minmax(0,1fr)]">
        {/* ------------------------------------------------------- side rail */}
        <aside className="flex flex-col gap-5">
          <nav className="flex flex-col gap-1" aria-label="Vocabulary views">
            <p className="px-2.5 pb-1 text-label text-ink-muted uppercase">Views</p>
            {VIEWS.map((view) => (
              <button
                key={view.value}
                type="button"
                onClick={() => selectView(view.value)}
                aria-current={scope === view.value ? "page" : undefined}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body transition-colors",
                  "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                  scope === view.value
                    ? "bg-surface-hover font-medium text-ink"
                    : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
                )}
              >
                <span>{view.label}</span>
              </button>
            ))}
          </nav>

          <div className="flex flex-col gap-1 border-t border-line pt-4">
            <div className="flex items-center justify-between gap-2 px-2.5 pb-1">
              <p className="text-label text-ink-muted uppercase">Lists</p>
              <IconButton
                icon={<Plus className="size-4" strokeWidth={2} />}
                label="Create a list"
                size="sm"
                onClick={() => {
                  setListError(null);
                  setListDialog({ open: true, mode: "create" });
                }}
              />
            </div>

            {lists.length === 0 ? (
              <p className="px-2.5 py-2 text-meta text-ink-muted">
                No lists yet — create one to group words by topic.
              </p>
            ) : (
              <ul className="flex flex-col gap-0.5">
                {lists.map((list) => (
                  <li key={list.id} className="group/li flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => selectList(list)}
                      aria-current={listId === list.id ? "page" : undefined}
                      className={cn(
                        "flex min-w-0 flex-1 items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-body transition-colors",
                        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
                        listId === list.id
                          ? "bg-surface-hover font-medium text-ink"
                          : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
                      )}
                    >
                      <span className="truncate">{list.name}</span>
                      <span className="shrink-0 text-meta text-ink-muted">
                        {list.wordCount}
                      </span>
                    </button>
                    <span className="flex shrink-0 gap-0.5 opacity-0 transition-opacity group-hover/li:opacity-100 focus-within:opacity-100">
                      <IconButton
                        icon={<PenIcon />}
                        label={`Rename ${list.name}`}
                        size="sm"
                        onClick={() => {
                          setListError(null);
                          setListDialog({
                            open: true,
                            mode: "rename",
                            initial: {
                              id: list.id,
                              name: list.name,
                              description: list.description,
                            },
                          });
                        }}
                      />
                      <IconButton
                        icon={<Trash2 className="size-4" strokeWidth={1.9} />}
                        label={`Delete ${list.name}`}
                        size="sm"
                        onClick={() => setConfirmDelete(list)}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>

        {/* ---------------------------------------------------------- content */}
        <section className="flex min-w-0 flex-col gap-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-title text-ink">{title}</h2>
              <p className="mt-1 text-meta text-ink-muted">
                {loading ? "Loading…" : `${total} word${total === 1 ? "" : "s"}`}
                {activeList?.description ? ` · ${activeList.description}` : ""}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-52">
                <Input
                  aria-label="Search saved vocabulary"
                  placeholder="Search saved words"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  fieldSize="sm"
                  iconLeft={<Search className="size-4" strokeWidth={1.9} />}
                  trailing={
                    search ? (
                      <IconButton
                        icon={<XIcon />}
                        label="Clear search"
                        size="sm"
                        onClick={() => setSearch("")}
                      />
                    ) : undefined
                  }
                />
              </div>
              <div className="w-44">
                <Select
                  aria-label="Sort vocabulary"
                  fieldSize="sm"
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                  options={SORT_OPTIONS}
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center gap-3 py-8 text-meta text-ink-muted">
              <Spinner size="sm" />
              Loading vocabulary…
            </div>
          ) : error ? (
            <Callout tone="error" title="Could not load vocabulary" onDismiss={() => setError(null)}>
              {error}
            </Callout>
          ) : items.length === 0 ? (
            <EmptyState
              icon={<BookMarkIcon />}
              title={emptyCopy.title}
              description={emptyCopy.description}
            />
          ) : (
            <div className="flex flex-col gap-2">
              {items.map((word) => (
                <VocabularyWordRow
                  key={word.id}
                  word={word}
                  onOpen={(w) => void openEntry(w)}
                  onToggleFavorite={(w) =>
                    void patchWord(w, { favorite: !w.favorite })
                  }
                  onStatusChange={(w, status) => void patchWord(w, { learningStatus: status })}
                  onManageLists={(w) => void openMembership(w)}
                  onRemoveFromList={
                    scope === "list" && listId
                      ? (w) => {
                          void (async () => {
                            const response = await fetch(
                              `/api/vocabulary/lists/items?listId=${listId}&vocabularyId=${w.id}`,
                              { method: "DELETE" },
                            );
                            if (response.ok) {
                              await loadWords();
                              await loadLists();
                            } else {
                              setRowError("The word could not be removed from this list.");
                            }
                          })();
                        }
                      : undefined
                  }
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ListDialog
        open={listDialog.open}
        mode={listDialog.mode}
        initial={listDialog.initial}
        saving={savingList}
        error={listError}
        onClose={() => setListDialog({ open: false, mode: "create" })}
        onSubmit={(values) => void submitList(values)}
      />

      <ListMembershipDialog
        open={membershipWord !== null}
        word={membershipWord}
        lists={lists}
        membership={membership}
        saving={membershipBusy}
        error={membershipError}
        onClose={() => setMembershipWord(null)}
        onToggle={(list, next) => void toggleMembership(list, next)}
      />

      <ConfirmDialog
        open={confirmDelete !== null}
        title={`Delete “${confirmDelete?.name ?? ""}”?`}
        message="The list will be removed. Its words stay in your vocabulary and in any other lists they belong to."
        confirmLabel="Delete list"
        tone="danger"
        onClose={() => setConfirmDelete(null)}
        onConfirm={() => void deleteList()}
      />
    </div>
  );
}

function PenIcon() {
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
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function ArrowLeftIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="m12 19-7-7 7-7" />
      <path d="M19 12H5" />
    </svg>
  );
}

function XIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden
    >
      <path d="M18 6 6 18M6 6l12 12" />
    </svg>
  );
}

function BookMarkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2Z" />
    </svg>
  );
}
