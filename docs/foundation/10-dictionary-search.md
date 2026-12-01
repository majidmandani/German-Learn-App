# 10 — Dictionary Search (Task 07)

## 1. Architecture

```
DictionarySearch (client)                 src/modules/dictionary/ui/
   │  debounced input · keyboard · history · pagination
   ├── GET /api/dictionary/suggest?q=…    src/app/api/dictionary/suggest/route.ts
   └── GET /api/dictionary/search?q=…     src/app/api/dictionary/search/route.ts
             │
             ▼
   searchDictionary() / suggestDictionary()          src/dictionary/search.ts
             │  tiered, index-driven candidate set
             ▼
   dictionary_entries · dictionary_forms · dictionary_senses ·
   dictionary_translations · dictionary_examples      (migration 2 + 3 + 4)

searchTypes.ts   DTOs only — imported by the client so the database driver
                 never reaches the browser bundle
searchHistory.ts pure history functions + localStorage helpers
```

- **Server-side only:** all SQL lives in `src/dictionary/search.ts`; the UI never queries.
- **Two HTTP endpoints** — `search` (paged) and `suggest` (autocomplete).
- **No new data source**: everything reads the Task 06 dataset.

## 2. Normalization strategy

`normalizeSearchQuery(raw)` produces three values:

| Field | Transformation | Example |
| --- | --- | --- |
| `original` | trimmed only — **what the user typed, kept for display** | `  Straße ` → `Straße` |
| `normalized` | collapse internal whitespace, strip `%_\\` (LIKE wildcards), strip leading/trailing punctuation, `toLocaleLowerCase("de")` | `"Haus,"` → `haus` |
| `folded` | ß→ss, ä→ae, ö→oe, ü→ue on top of `normalized` | `Straße` → `strasse` |

Rules honoured:
- Umlauts and ß are **preserved** in `normalized`; folding is a *separate* column used only for
  matching, so the canonical spelling in results is never destroyed.
- `Straße` and `Strasse` fold to the same value → both find the same entry; the stored headword
  stays `Straße` (asserted in tests).
- Internal hyphens are kept (`Haus-Tür`), so linguistic distinctions survive.
- English translations are matched against `text_norm` (already lowercased at import).

## 3. Ranking implementation

Rank is computed as `MIN(base_rank)` over index-driven candidate branches:

| Rank | Meaning | Branch |
| --- | --- | --- |
| 1 | exact German headword | `dictionary_entries.headword_folded = q` |
| 2 | exact inflected-form match | `dictionary_forms.form_folded = q` |
| 3 | exact English translation | `dictionary_translations.text_norm = q` |
| 4 | strong prefix match | headword / form / translation `LIKE q%` |
| 5 | relevant partial match | `LIKE %q%` (tiers 2–3 only) |

Tie-breakers within a rank: content part-of-speech first (`noun, verb, adjective, adverb`), then
shorter headword, then alphabetical.

**Three-tier execution** — the key performance decision:

1. **Tier 1 (always):** exact + prefix branches, every one of them index-backed.
2. **Tier 2 (only if tier 1 returns fewer than 3 rows):** adds leading-wildcard `contains`
   matching on headwords and English translations.
3. **Tier 3 (only if tier 2 still returns nothing):** `contains` over the 418k-row inflection
   table — the most expensive branch, never run when unneeded.

Escalating at `< 3` rather than `< limit` avoids padding pages with loosely related rows and keeps
the common path on indexes.

Not used in ranking (data does not exist — documented rather than faked): **frequency**
(not in the dataset), **source reliability** (single source), **CEFR** (always NULL).
Relationship-based matches are not a search tier: `dictionary_relationships.target_word` has no
folded column, so it cannot be matched with the same normalisation without a schema addition.

## 4. Autocomplete

- `GET /api/dictionary/suggest?q=` → German headwords first (exact → prefix → contains, ordered
  by score, length, alpha), then English translation terms; de-duplicated; ≤ 8 items.
- **250 ms debounce** in the client; one request per pause, previous request aborted.
- **Minimum 2 characters** — 1-character prefixes match a large share of the dictionary, are
  noisy, and cost a full scan (measured: 13.6 ms average at ≥ 2 chars).
- Keyboard: `↓`/`↑` move the active option (`aria-activedescendant`), `Enter` executes the
  highlighted suggestion, `Enter` with no highlight searches the typed text, `Escape` closes
  suggestions and a second `Escape` clears the field.
- Selecting a suggestion runs the search immediately.

## 5. Search history

- Stored in **`localStorage`** under `deutschwerk.recentSearches` — deliberately *outside* the
  dictionary dataset, so user input never mixes with licensed rows and no DB write happens per
  search.
- `addRecentSearch` ignores **consecutive** duplicates (case-insensitive), moves older repeats to
  the front instead of duplicating them, caps at **12**, ignores empty queries.
- UI: one-click chips to re-run a previous search, plus a **Clear history** action.
- Pure functions in `src/dictionary/searchHistory.ts` are unit-tested with a fake storage object.

## 6. Performance measurements

Measured on the **actually imported dataset**: **60,000 entries · 90,539 senses ·
127,162 translations · 418,097 inflected forms** (135 MB before forms → **291 MB** after).
7 runs per case after a warm-up, `limit=25`.

| Query class | Query | Results | Tier | p50 | max |
| --- | --- | --- | --- | --- | --- |
| exact headword | `Haus` | 25 | exact-prefix | **81.5 ms** | 118 ms |
| exact (umlaut) | `schön` | 24 | exact-prefix | **75.8 ms** | 80 ms |
| prefix | `geh` | 25 | exact-prefix | **92.7 ms** | 104 ms |
| prefix (long) | `wörter` | 5 | exact-prefix | **75.1 ms** | 82 ms |
| contains | `sammlung` | 5 | exact-prefix | **68.9 ms** | 72 ms |
| English → German | `house` | 25 | exact-prefix | **85.3 ms** | 97 ms |
| English multi-word (no match) | `to make a decision` | 0 | all tiers | 347.5 ms | 369 ms |
| inflected form | `Häuser` | 3 | exact-prefix | **78.0 ms** | 81 ms |
| inflected form | `gegangen` | 6 | contains | 176.7 ms | 196 ms |
| ß/ss variant | `Strasse` | 21 | exact-prefix | **78.6 ms** | 83 ms |
| mid-form partial | `äuser` | 25 | contains | 191.0 ms | 217 ms |
| empty query | — | 0 | — | 0 ms | 0 ms |
| **autocomplete** `suggest("geh")` | | | | **13.6 ms avg** | |
| second page (`offset=25`) | | | | **92 ms** | |

**Before optimisation** the same measurements were **463 ms (exact) / 1,100 ms (contains)**.
Two fixes produced the improvement:

1. **Migration 4** added `dictionary_translations(sense_id)` — result assembly was full-scanning
   127k translation rows per search — plus `(language, text_norm)` for English prefix lookups.
2. **Rewrote candidate selection** from a single `WHERE … OR … EXISTS(…)` (which forced SQLite to
   scan all 60k entries and run correlated subqueries per row) into a **`UNION ALL` of six
   index-driven branches** wrapped in `GROUP BY entry_id, MIN(base_rank)`.

All figures are real timings from `scripts/benchmark-search.ts` / the test suite — none are
extrapolated.

## 7. Tests

`npx vitest run` → **5 files, 116 tests, all passing** (temporary databases only).
New file `tests/dictionary-search.test.ts` covers: exact German search, case-insensitivity,
multiple meanings and translations, grammatical fields, partial words, compound headwords,
`Straße`/`Strasse` both ways, umlauts, English→German, several translations for one English word,
all five inflection cases (`Häuser→Haus`, `ging→gehen`, `gegangen→gehen`, `schöner→schön`,
`größte→groß`), searched-form reporting, no invented base forms, ranking order, bounded result
sets, empty/no-result queries, offset pagination without duplicates, `hasMore`, autocomplete
(German prefix, English terms, umlaut folding, length cap, empty/short), the eight history
behaviours including corrupted-storage tolerance, and **p95 latency against 3,000 real imported
records** (exact < 120 ms, prefix < 150 ms, contains/English < 250 ms).

## 8. Files

**Created:** `src/dictionary/search.ts`, `src/dictionary/searchTypes.ts`,
`src/dictionary/searchHistory.ts`, `src/app/api/dictionary/search/route.ts`,
`src/app/api/dictionary/suggest/route.ts`,
`src/modules/dictionary/ui/{DictionarySearch,SearchResultCard,DictionaryPage}.tsx`,
`scripts/benchmark-search.ts`, `tests/dictionary-search.test.ts`,
`docs/foundation/10-dictionary-search.md`.
**Modified:** `src/db/migrations.ts` (migrations 3 + 4), `src/db/schema.ts` (`dictionary_forms`),
`src/dictionary/parseKaikki.ts` (inflection extraction), `src/dictionary/importer.ts`
(form insertion + `--forms` backfill mode), `scripts/import-dictionary.ts` (`--forms`),
`src/ui/primitives/Input.tsx` (`ref` prop, React 19).
**Dependencies added:** none.

## 9. Known limitations

- **Multi-word English phrases** like *"to make a decision"* return nothing: the source stores
  translations as individual terms, not phrases. Documented rather than guessed.
- **Frequency and CEFR** do not exist in the dataset, so they do not influence ranking.
- **Relationship (synonym/compound) matching** is not a search tier (no folded column on
  `dictionary_relationships.target_word`).
- **Contains-tier recall is bounded**: a query returns "contains" matches only when the indexed
  tiers find fewer than 3 rows, so mid-word matches can be fewer than a full scan would give.
- **No FTS5 index**: `LIKE`-based matching tops out around 70–90 ms at this size; a full-text
  index is the next step if the dataset grows past ~200k entries or latency becomes noticeable.
- **No entry detail page, playback, favourites or flashcards** — out of scope for Task 07.
- Autocomplete and search history are client-side only; history is not synchronised.
