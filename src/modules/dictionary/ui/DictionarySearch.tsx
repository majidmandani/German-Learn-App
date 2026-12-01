"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import {
  Badge,
  Button,
  Callout,
  EmptyState,
  IconButton,
  Input,
  Spinner,
} from "@/ui";
import { cn } from "@/lib/cn";
import type { SearchResponse, Suggestion } from "@/dictionary/searchTypes";
import {
  addRecentSearch,
  clearRecentSearches,
  normalizeHistoryQuery,
  readRecentSearches,
  removeRecentSearch,
  writeRecentSearches,
  type RecentSearch,
} from "@/dictionary/searchHistory";
import { SearchResultCard } from "./SearchResultCard";
import { DictionaryEntryView } from "./DictionaryEntryView";

const PAGE_SIZE = 25;
const SUGGEST_DEBOUNCE_MS = 250;

export function DictionarySearch({
  onReviewEntry,
}: {
  /** Handed to the entry view so a word can be reviewed straight away. */
  onReviewEntry?: (entryId: string) => void;
} = {}) {
  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offset, setOffset] = useState(0);

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [activeSuggestion, setActiveSuggestion] = useState(-1);

  const [recent, setRecent] = useState<RecentSearch[]>([]);

  // Detail view state. Held here (not in the URL router) so returning to the
  // results restores the previous query, results and scroll position.
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [entrySearchTerm, setEntrySearchTerm] = useState("");

  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestAbort = useRef<AbortController | null>(null);
  const searchAbort = useRef<AbortController | null>(null);

  useEffect(() => {
    setRecent(readRecentSearches(window.localStorage));
  }, []);

  const closeSuggestions = useCallback(() => {
    setSuggestionsOpen(false);
    setActiveSuggestion(-1);
  }, []);

  /* ---------------------------------------------------------- autocomplete */

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const term = normalizeHistoryQuery(input);

    if (term.length < 2) {
      setSuggestions([]);
      closeSuggestions();
      return;
    }

    debounceRef.current = setTimeout(async () => {
      suggestAbort.current?.abort();
      const controller = new AbortController();
      suggestAbort.current = controller;
      try {
        const res = await fetch(
          `/api/dictionary/suggest?q=${encodeURIComponent(term)}&limit=8`,
          { signal: controller.signal },
        );
        if (!res.ok) return;
        const data = (await res.json()) as { suggestions: Suggestion[] };
        setSuggestions(data.suggestions);
        setSuggestionsOpen(data.suggestions.length > 0);
        setActiveSuggestion(-1);
      } catch {
        /* aborted or offline — suggestions are optional */
      }
    }, SUGGEST_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [input, closeSuggestions]);

  /* ------------------------------------------------------------- searching */

  const runSearch = useCallback(
    async (rawQuery: string, nextOffset = 0) => {
      const cleaned = normalizeHistoryQuery(rawQuery);
      if (!cleaned) {
        setQuery("");
        setResponse(null);
        setError(null);
        return;
      }

      searchAbort.current?.abort();
      const controller = new AbortController();
      searchAbort.current = controller;

      if (nextOffset === 0) {
        setLoading(true);
        setOffset(0);
      } else {
        setLoadingMore(true);
      }
      setError(null);
      closeSuggestions();

      try {
        const res = await fetch(
          `/api/dictionary/search?q=${encodeURIComponent(cleaned)}&limit=${PAGE_SIZE}&offset=${nextOffset}`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error(`search failed (${res.status})`);
        const data = (await res.json()) as SearchResponse;

        setQuery(cleaned);
        setOffset(nextOffset);
        setResponse((previous) =>
          nextOffset === 0 || !previous
            ? data
            : { ...data, results: [...previous.results, ...data.results] },
        );
        setRecent((current) => {
          const next = addRecentSearch(current, cleaned);
          writeRecentSearches(window.localStorage, next);
          return next;
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") return;
        setError("Search is temporarily unavailable. Please try again.");
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [closeSuggestions],
  );

  const clearAll = useCallback(() => {
    setInput("");
    setQuery("");
    setResponse(null);
    setError(null);
    setOffset(0);
    closeSuggestions();
    inputRef.current?.focus();
  }, [closeSuggestions]);

  const applySuggestion = useCallback(
    (suggestion: Suggestion) => {
      setInput(suggestion.text);
      void runSearch(suggestion.text);
    },
    [runSearch],
  );

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" && suggestionsOpen && suggestions.length > 0) {
      event.preventDefault();
      setActiveSuggestion((index) => (index + 1) % suggestions.length);
      return;
    }
    if (event.key === "ArrowUp" && suggestionsOpen && suggestions.length > 0) {
      event.preventDefault();
      setActiveSuggestion((index) =>
        index <= 0 ? suggestions.length - 1 : index - 1,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (suggestionsOpen && activeSuggestion >= 0 && suggestions[activeSuggestion]) {
        applySuggestion(suggestions[activeSuggestion]);
      } else {
        void runSearch(input);
      }
      return;
    }
    if (event.key === "Escape") {
      if (suggestionsOpen) {
        event.preventDefault();
        closeSuggestions();
      } else if (input) {
        event.preventDefault();
        clearAll();
      }
    }
  };

  /* ----------------------------------------------------- entry detail view */

  const syncUrl = useCallback((searchQuery: string, entryId?: string | null) => {
    const params = new URLSearchParams();
    if (entryId) params.set("entry", entryId);
    else if (searchQuery) params.set("q", searchQuery);
    const next = params.toString() ? `?${params.toString()}` : window.location.pathname;
    window.history.replaceState(null, "", next);
  }, []);

  const openEntry = useCallback(
    (entryId: string) => {
      setSelectedEntryId(entryId);
      setEntrySearchTerm(query);
      syncUrl(query, entryId);
      window.scrollTo({ top: 0 });
    },
    [query, syncUrl],
  );

  const backToResults = useCallback(() => {
    setSelectedEntryId(null);
    syncUrl(query);
  }, [query, syncUrl]);

  // Deep links: /dictionary?entry=… opens the entry, /dictionary?q=… re-runs
  // the search, so a shared or restored URL behaves like the original visit.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const entry = params.get("entry");
    const term = params.get("q");
    if (entry) {
      setSelectedEntryId(entry);
    } else if (term) {
      setInput(term);
      void runSearch(term);
    }
    // Mount-only: restoring state once must not re-run on every keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (selectedEntryId) {
    return (
          <DictionaryEntryView
            entryId={selectedEntryId}
            searchedForm={entrySearchTerm}
            onBack={backToResults}
            onOpenEntry={openEntry}
            onReview={onReviewEntry}
          />
    );
  }

  const hasQuery = query.length > 0;
  const results = response?.results ?? [];

  return (
    <div className="flex flex-col gap-5">
      {/* ------------------------------------------------------------ form */}
      <div className="relative flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="relative min-w-64 flex-1">
            <Input
              ref={inputRef}
              label="Search"
              placeholder="German or English — e.g. Haus, to run, schön"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              onKeyDown={onKeyDown}
              role="combobox"
              aria-expanded={suggestionsOpen}
              aria-controls="dictionary-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={
                activeSuggestion >= 0 ? `suggestion-${activeSuggestion}` : undefined
              }
              autoComplete="off"
              iconLeft={<Search className="size-4" strokeWidth={1.9} />}
              trailing={
                input ? (
                  <IconButton
                    icon={<X className="size-4" strokeWidth={2} />}
                    label="Clear search"
                    size="sm"
                    onClick={clearAll}
                  />
                ) : undefined
              }
            />
          </div>

          <Button
            onClick={() => void runSearch(input)}
            loading={loading}
            className="h-[var(--control-h-md)]"
          >
            Search
          </Button>
        </div>

        {suggestionsOpen && suggestions.length > 0 ? (
          <ul
            id="dictionary-suggestions"
            role="listbox"
            aria-label="Search suggestions"
            className="absolute top-full left-0 z-20 mt-1 max-h-72 w-full max-w-xl overflow-auto rounded-lg border border-line bg-surface shadow-[var(--shadow-overlay)] ds-scroll"
          >
            {suggestions.map((suggestion, index) => (
              <li key={`${suggestion.type}-${suggestion.text}`} role="none">
                <button
                  id={`suggestion-${index}`}
                  type="button"
                  role="option"
                  aria-selected={index === activeSuggestion}
                  onMouseEnter={() => setActiveSuggestion(index)}
                  onClick={() => applySuggestion(suggestion)}
                  className={cn(
                    "flex w-full items-center gap-2 px-3 py-2 text-left text-body transition-colors",
                    index === activeSuggestion
                      ? "bg-surface-hover text-ink"
                      : "text-ink-soft hover:bg-surface-hover/60",
                  )}
                >
                  {suggestion.article ? (
                    <span lang="de" className="text-meta text-accent-secondary">
                      {suggestion.article}
                    </span>
                  ) : null}
                  <span lang={suggestion.type === "de" ? "de" : "en"} className="truncate">
                    {suggestion.text}
                  </span>
                  <span className="ml-auto shrink-0">
                    <Badge tone="neutral">
                      {suggestion.type === "de" ? "German" : "English"}
                    </Badge>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* --------------------------------------------------------- history */}
      {recent.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label text-ink-muted uppercase">Recent</span>
          {recent.map((item) => (
            <button
              key={item.query}
              type="button"
              onClick={() => {
                setInput(item.query);
                void runSearch(item.query);
              }}
              className={cn(
                "rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-soft",
                "transition-colors hover:border-surface-hover hover:bg-surface-hover hover:text-ink",
                "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
              )}
            >
              {item.query}
            </button>
          ))}
          <Button
            variant="text"
            size="sm"
            onClick={() => {
              const next = clearRecentSearches();
              writeRecentSearches(window.localStorage, next);
              setRecent(next);
            }}
          >
            Clear history
          </Button>
        </div>
      ) : null}

      {/* ----------------------------------------------------------- state */}
      {error ? (
        <Callout tone="error" title="Search failed" onDismiss={() => setError(null)}>
          {error}
        </Callout>
      ) : null}

      {loading ? (
        <div className="flex items-center gap-3 py-6 text-meta text-ink-muted">
          <Spinner size="sm" />
          Searching the dictionary…
        </div>
      ) : null}

      {!loading && !error && hasQuery && results.length === 0 ? (
        <EmptyState
          icon={<Search className="size-5" strokeWidth={1.8} />}
          title={`No results for “${query}”`}
          description="Check the spelling, try the other language, or use a shorter part of the word. Umlauts and ß are matched, and ss/ß variants are treated as equivalent."
        />
      ) : null}

      {!loading && !hasQuery && !error ? (
        <EmptyState
          icon={<Search className="size-5" strokeWidth={1.8} />}
          title="Search the German–English dictionary"
          description="Type a German word (Haus, laufen, schön, sich freuen) or an English one (house, to run, appointment). Partial words and inflected forms such as Häuser or gegangen are resolved to their base form."
        />
      ) : null}

      {/* --------------------------------------------------------- results */}
      {results.length > 0 ? (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-meta text-ink-muted">
              {results.length} result{results.length === 1 ? "" : "s"} for{" "}
              <span className="text-ink-soft">“{response?.searchedForm}”</span>
            </p>
            <p className="text-meta tabular-nums text-ink-muted">
              {response?.tookMs ?? 0} ms
            </p>
          </div>

          <div className="flex flex-col gap-3">
            {results.map((result) => (
              <SearchResultCard
                key={result.entryId}
                result={result}
                searchedForm={response?.searchedForm ?? query}
                onOpen={() => openEntry(result.entryId)}
              />
            ))}
          </div>

          {response?.hasMore ? (
            <div className="flex justify-center pt-1">
              <Button
                variant="secondary"
                loading={loadingMore}
                onClick={() => void runSearch(query, offset + PAGE_SIZE)}
              >
                Load more results
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}


