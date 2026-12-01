"use client";

import { useEffect, useState } from "react";
import { Badge, PageContainer, PageHeader, Tabs } from "@/ui";
import { DictionarySearch } from "./DictionarySearch";
import { VocabularyManager } from "./VocabularyManager";
import { ReviewDashboard } from "./ReviewDashboard";

type View = "search" | "vocabulary" | "review";

const VIEWS: Array<{ value: View; label: string }> = [
  { value: "search", label: "Search" },
  { value: "vocabulary", label: "My vocabulary" },
  { value: "review", label: "Review" },
];

/**
 * Module 1 page: dictionary search, vocabulary management and flashcard
 * review. The search and vocabulary panels stay mounted so switching tabs
 * preserves the current query, results and open entry; the review panel is
 * mounted on demand because it loads its own statistics.
 */
export function DictionaryPage() {
  const [view, setView] = useState<View>("search");
  const [reviewEntryId, setReviewEntryId] = useState<string | null>(null);

  useEffect(() => {
    const initial = new URLSearchParams(window.location.search).get("view");
    if (initial === "vocabulary" || initial === "review") setView(initial);
  }, []);

  const changeView = (next: string) => {
    const value = (VIEWS.some((item) => item.value === next) ? next : "search") as View;
    setView(value);
    const params = new URLSearchParams(window.location.search);
    if (value === "search") params.delete("view");
    else params.set("view", value);
    const query = params.toString();
    window.history.replaceState(
      null,
      "",
      query ? `?${query}` : window.location.pathname,
    );
  };

  return (
    <PageContainer className="flex flex-col gap-6">
      <PageHeader
        title="Dictionary"
        description="Search German and English headwords, keep the words you want to learn, and review them with spaced repetition."
        meta={<Badge tone="neutral">Module 1</Badge>}
      >
        <Tabs
          aria-label="Dictionary sections"
          value={view}
          onValueChange={changeView}
          items={VIEWS}
        />
      </PageHeader>

      <div className={view === "search" ? undefined : "hidden"}>
        <DictionarySearch
          onReviewEntry={(id) => {
            setReviewEntryId(id);
            changeView("review");
          }}
        />
      </div>

      <div className={view === "vocabulary" ? undefined : "hidden"}>
        <VocabularyManager />
      </div>

      {view === "review" ? (
        <ReviewDashboard
          entryId={reviewEntryId}
          onEntryConsumed={() => setReviewEntryId(null)}
        />
      ) : null}
    </PageContainer>
  );
}
