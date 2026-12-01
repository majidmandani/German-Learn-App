# 12 — Vocabulary Favorites & Custom Lists (Task 09)

## 1. Features implemented

| Area | Behaviour |
| --- | --- |
| **Favourites** | Star toggles from the entry page and from any vocabulary row; persisted in `vocabulary.favorite`; identified in search results (entry page badge) and in the manager; a dedicated **Favourites** view; one record per word (keyed by dictionary entry, headword fallback) so duplicates are impossible |
| **Custom lists** | Create / rename / delete with confirmation, word counts, description, created & updated timestamps; add & remove words; one word in any number of lists; search and sort inside a list |
| **Personal notes** | Add / edit / delete on the entry page, stored in `vocabulary.notes`, full Unicode (tested with German characters), never written into the dictionary definition |
| **Learning status** | `new · learning · difficult · mastered`, changeable from the entry page and from every row via a compact select; shown on both surfaces |
| **Management interface** | Tab **My vocabulary** inside the Dictionary section: side rail (Favourites / All saved / Difficult / Mastered + list management) and a content pane with search, sort and rows |
| **Row content** | article, headword, English meaning, part of speech, status, favourite star, note indicator, list count, list-removal action |
| **Navigation** | selecting a row opens the existing dictionary entry detail view (same `DictionaryEntryView`); rows without an entry link resolve the headword through search and report clearly when it no longer exists |

## 2. Database changes (migration `5 — vocabulary_lists`)

| Change | Purpose |
| --- | --- |
| `vocabulary.entry_id` → `dictionary_entries(id) ON DELETE SET NULL` | links a saved word to its dictionary entry; `NULL` for pre-existing rows, and a deleted dictionary entry never removes the user's word |
| `idx_vocabulary_entry` | lookup by entry |
| `vocabulary_lists(id, name, description, created_at, updated_at)` | personal lists |
| `vocabulary_list_items(id, list_id, vocabulary_id, added_at)` | membership |
| **`ux_vocab_list_item (list_id, vocabulary_id)`** | **database constraint**: a word can appear at most once per list |
| `idx_vocab_list_items_vocab (vocabulary_id)` | reverse lookup |
| status normalisation statement | maps values outside `new/learning/difficult/mastered` → `learning`; **deletes nothing** and is a no-op on healthy data (no code has ever written another value) |

Relationships: `vocabulary_lists 1—N vocabulary_list_items N—1 vocabulary 1—1 dictionary_entries`
— transitively **many-to-many between lists and dictionary entries with no duplicated rows**.
Deleting a list cascades only to `vocabulary_list_items`; vocabulary and dictionary data are
untouched (tested).

**Why lists point at `vocabulary` rather than directly at `dictionary_entries`:** one row per saved
word carries the favourite/notes/status state, so a word saved from three lists is stored once.

## 3. UI components created

| Component | File |
| --- | --- |
| `VocabularyManager` | `src/modules/dictionary/ui/VocabularyManager.tsx` — scope rail, list rail, search/sort, fetch, mutations, entry-view switching, all empty/error states |
| `VocabularyWordRow` | `VocabularyWordRow.tsx` — row display + status select + star + list actions |
| `ListDialog`, `ListMembershipDialog` | `VocabularyDialogs.tsx` — create/rename modal, per-list membership checkboxes |
| `DictionaryPage` | now renders **Search / My vocabulary** tabs, keeping both panels mounted so the search query, results and open entry survive a tab switch |

Reused from Task 02/03: `PageContainer`, `PageHeader`, `Tabs`, `Input`, `Select`, `IconButton`,
`Checkbox`, `Modal`, `ConfirmDialog`, `Callout`, `EmptyState`, `Spinner`, `Badge`, `DictionaryEntryView`.
**No new dependencies.**

### API surface
- `GET /api/vocabulary` — `scope=all|favorites|difficult|mastered|list`, `listId`, `search`, `sort`, paging
- `PATCH /api/vocabulary` — `{ id, favorite?, learningStatus?, notes? }`
- `GET/POST/PATCH/DELETE /api/vocabulary/lists`
- `POST/DELETE /api/vocabulary/lists/items`
- `PATCH /api/dictionary/entry` now also accepts `status`

Data access lives entirely in `src/data/repositories/{vocabularyRepo,vocabularyListsRepo}.ts`;
components never query the database.

## 4. Test results

`npx vitest run` → **7 files, 163 tests, all passing** (temporary databases, real Task 06 fixture
records). New `tests/vocabulary-management.test.ts` (27 tests):

**Favourites** — add/remove without duplicates · saved word links to its dictionary entry ·
**persistence across a restart** · graceful handling of missing records.
**Status** — manual change through the entry patch and the repository · unknown status rejected.
**Notes** — add/edit/delete with German characters (`Straße`, `Größe`) · note never appears in the
dictionary definition.
**Lists** — create/rename/delete · empty name rejected · duplicate membership refused by the
unique index · one word in several lists · removal from one list leaves the others and the word
intact · **deleting a list keeps vocabulary, other lists and dictionary entries** · word counts.
**Queries** — empty state for a new user · scope filters · headword **and** English-meaning search ·
alphabetical/status sorting · single-list scoping with membership ids · saved word → dictionary
entry navigation.
**Migration** — every migration applied, rows survive a reopen, list tables + `ux_vocab_list_item`
+ `entry_id` column present, status normalisation keeps rows, unique constraint actually rejects a
duplicate, list deletion cascades to membership only.

## 5. Files

**Created:** `src/data/repositories/vocabularyListsRepo.ts`,
`src/app/api/vocabulary/route.ts`, `src/app/api/vocabulary/lists/route.ts`,
`src/app/api/vocabulary/lists/items/route.ts`,
`src/modules/dictionary/ui/{VocabularyManager,VocabularyWordRow,VocabularyDialogs}.tsx`,
`tests/vocabulary-management.test.ts`, `docs/foundation/12-vocabulary-management.md`.
**Modified:** `src/db/migrations.ts` (migration 5), `src/db/schema.ts`,
`src/data/repositories/vocabularyRepo.ts` (statuses, lookups, `ensureSavedWord`, management query),
`src/dictionary/{entry,entryTypes}.ts` (status + entry link), `src/app/api/dictionary/entry/route.ts`,
`src/modules/dictionary/ui/DictionaryPage.tsx` (tabs), `tests/dictionary-entry.test.ts`.
**Dependencies added:** none.

## 6. Known limitations

- **No unique constraint on `vocabulary.german`.** Duplicate prevention is enforced transactionally
  in `ensureSavedWord`/`patchDictionaryEntry` (entry id first, headword second). A partial unique
  index on `entry_id` was not added because legacy rows share `NULL`, which SQLite treats as
  distinct.
- **Legacy saved words have `entry_id = NULL`** until they are next touched; the manager resolves
  them through search on click and shows "entry unavailable" when the word is no longer in the
  dataset.
- **One note per word** (`vocabulary.notes`), not a note collection.
- **No spaced repetition, no flashcards, no automatic mastery** — status changes are manual only.
- **No multi-select bulk actions** and no drag-and-drop between lists.
- **List names are not unique** — two lists may share a name.
- The management UI is a client-side tab inside `/dictionary`; there is no standalone `/vocabulary`
  route or sidebar entry yet (it is reachable only from the Dictionary section, as specified).
- UI behaviour (dialogs, optimistic row updates) is covered by code review and API-level tests;
  the project has no browser test runner.
