/**
 * Recent-search history.
 *
 * Kept entirely separate from the dictionary dataset: it lives in browser
 * `localStorage`, so it never touches the database and never mixes user input
 * with licensed dictionary rows. The list functions are pure and unit-tested;
 * the hook below only does storage I/O.
 */

export interface RecentSearch {
  query: string;
  /** ISO-8601 timestamp of when the search was executed. */
  at: string;
}

export const MAX_RECENT_SEARCHES = 12;
export const RECENT_SEARCHES_KEY = "deutschwerk.recentSearches";

/** Trim + collapse internal whitespace; keeps the user's own casing for display. */
export function normalizeHistoryQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/**
 * Adds a query to the front of the list.
 * - consecutive repeats are ignored (no duplicate consecutive searches)
 * - an earlier occurrence is moved to the front rather than duplicated
 * - the list is capped
 */
export function addRecentSearch(
  list: readonly RecentSearch[],
  query: string,
  now: Date = new Date(),
): RecentSearch[] {
  const cleaned = normalizeHistoryQuery(query);
  if (!cleaned) return [...list];

  const newest = list[0];
  if (newest && normalizeHistoryQuery(newest.query).toLocaleLowerCase("de") === cleaned.toLocaleLowerCase("de")) {
    return [...list];
  }

  const withoutDuplicate = list.filter(
    (item) => normalizeHistoryQuery(item.query).toLocaleLowerCase("de") !== cleaned.toLocaleLowerCase("de"),
  );

  return [{ query: cleaned, at: now.toISOString() }, ...withoutDuplicate].slice(
    0,
    MAX_RECENT_SEARCHES,
  );
}

export function removeRecentSearch(
  list: readonly RecentSearch[],
  query: string,
): RecentSearch[] {
  const target = normalizeHistoryQuery(query).toLocaleLowerCase("de");
  return list.filter(
    (item) => normalizeHistoryQuery(item.query).toLocaleLowerCase("de") !== target,
  );
}

export function clearRecentSearches(): RecentSearch[] {
  return [];
}

/** Reads the list, tolerating a missing or corrupted stored value. */
export function readRecentSearches(storage: Pick<Storage, "getItem">): RecentSearch[] {
  try {
    const raw = storage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentSearch =>
          !!item &&
          typeof item === "object" &&
          typeof (item as RecentSearch).query === "string" &&
          typeof (item as RecentSearch).at === "string",
      )
      .slice(0, MAX_RECENT_SEARCHES);
  } catch {
    return [];
  }
}

export function writeRecentSearches(
  storage: Pick<Storage, "setItem">,
  list: readonly RecentSearch[],
): void {
  try {
    storage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(list));
  } catch {
    /* storage full or unavailable — history is non-critical */
  }
}
