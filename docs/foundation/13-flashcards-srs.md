# 13 — Flashcards & Spaced Repetition (Task 10)

## 1. Algorithm and version

| | |
| --- | --- |
| Algorithm | **FSRS** (Free Spaced Repetition Scheduler) |
| Implementation | **`ts-fsrs` v5.4.2** (npm, TypeScript port of the reference FSRS implementation) |
| Version recorded at runtime | `FSRSVersion` from the library, stored in `srs_config.version` |
| Parameters | library defaults — `request_retention`, `maximum_interval`, `w[]`, `enable_fuzz`, `enable_short_term`, learning/relearning steps — persisted as JSON in `srs_config.params_json` |
| Ratings | `Again (1) · Hard (2) · Good (3) · Easy (4)` |
| States | `New (0) · Learning (1) · Review (2) · Relearning (3)` |

**Why FSRS rather than a custom algorithm:** the task forbids inventing scheduling formulas.
FSRS is the established, open algorithm used by Anki's default scheduler; `ts-fsrs` is its
maintained TypeScript implementation (the same code path used by the open-spaced-repetition
project), so the maths is neither hand-written nor approximated. A custom SM-2 variant was
rejected: it would be an unverified reimplementation with no reference to test against.

**What this project adds on top:** only type adaptation (`src/core/srs/fsrs.ts`) — converting
the library's `Card` to/from the `flashcards` row, formatting intervals, and previewing what each
rating would do. No scheduling formula lives anywhere else.

## 2. Scheduling implementation

```
src/core/srs/fsrs.ts          pure: getScheduler(), newCard(), reviewCard(),
                              previewIntervals(), formatInterval(), cardToRow()/rowToCard()
src/core/srs/reviewTypes.ts   DTOs shared by server and client (no db import)
src/data/repositories/reviewRepo.ts
                              persistence + session orchestration:
                              ensureSrsConfig · ensureFlashcards · getReviewStats ·
                              getReviewHistory · createSession · getSession ·
                              answerSession · finishSession · listRecentSessions
```

- **Initial learning** — a new card is created with `createEmptyCard()`, `state = New`,
  `due = now`, so it is immediately eligible.
- **Repeated reviews** — `FSRS.next(card, now, rating)` produces the next `Card` + `ReviewLog`;
  both are written (`flashcards` updated, `review_logs` appended).
- **Overdue** — `due_at < start of today` **and** `last_review_at IS NOT NULL` (a card created
  today but never reviewed is *new*, not overdue).
- **Next review date** — stored as `due_at` and shown as an interval label
  (`in 30 min`, `tomorrow`, `in 12 days`, `overdue by 2 days`).
- **Restarts** — all state is in SQLite; a reopen restores schedule and history (tested).
- **Ratings preview** — `FSRS.repeat(card, now)` gives the interval each button would produce, so
  the four buttons show `today / 3 days / 12 days …` before the user commits.

## 3. Flashcard interface

`ReviewSession` (client): **front** = German word, article, IPA, play button, card state,
"Show answer" (`Space`/`Enter`); **back** = numbered English meanings, part of speech, grammar
chips (plural / participle), source example sentence with its translation, IPA, audio, and the
four rating buttons (`1`–`4`) each showing its predicted interval. Sides cross-fade
(`ds-fade-in`). Progress bar, `Card n of N`, `remaining`, and **Exit session** (submitted reviews
are kept). A completion summary shows the session's own rating breakdown.

**Double-submit protection:** the queue pointer must still be on the card being answered; a second
submission for the same card returns **409** and the client resynchronises.

## 4. Database changes — migration `6 — spaced_repetition`

| Table | Purpose |
| --- | --- |
| `srs_config` | single row: algorithm, version, params JSON |
| `flashcards` | scheduling state, **`vocabulary_id UNIQUE`** → at most one card per saved word (per user), cascade on vocabulary delete |
| `review_sessions` | fixed card queue (JSON), position, status `running/completed/exited`, counts, timestamps |
| `review_logs` | append-only history: rating, reviewed_at, **previous and next** state/due/stability, elapsed & scheduled days, duration |

Indexes: `flashcards(due_at)`, `flashcards(state)`, `review_sessions(started_at)`,
`review_logs(reviewed_at)`, `review_logs(vocabulary_id, reviewed_at)`.

Updating a schedule only *appends* to `review_logs`; favourites, lists, notes and learning status
are untouched (tested). No existing row is deleted or rewritten.

## 5. Review sources

`due · overdue · all · favorites · difficult · new · list · entry`
Pool sources start from saved vocabulary, always ensure a scheduling row exists, then keep cards
that are **due today or earlier** (or *never reviewed* for `new`). `due`/`overdue` query the
schedule directly. Queues are ordered **most overdue first** and capped at **200 cards**.
Cards are deduplicated by `flashcards.id`, so a word in five lists appears once; separate sessions
are how you review it again.

## 6. Review statistics and definitions

| Metric | Definition |
| --- | --- |
| **Due today** | `due_at ≤ end of today` (includes overdue) |
| **Overdue** | `due_at < start of today` **and** already reviewed at least once |
| **New cards** | `state = New` and never reviewed |
| **Reviewed today** | `review_logs` rows with `reviewed_at ≥ start of today` |
| **Scheduled** | total `flashcards` rows (equals saved words after initialisation) |
| **Streak** | consecutive local days with ≥1 review, counting back from today (or yesterday if today has none) |
| **Retention** | **(Hard + Good + Easy) ÷ all reviews** — i.e. 1 − Again rate. `null` when nothing was reviewed |
| **Reviews per day** | last 14 days from `review_logs` |
| **Upcoming due** | next 7 days grouped from `flashcards.due_at` |

Nothing is estimated: every figure is a count over real rows, and empty states say so.

## 7. Test results

`npx vitest run` → **8 files, 194 tests, all passing**. New `tests/spaced-repetition.test.ts`
(**31 tests**):

*FSRS against the reference implementation* — algorithm version recorded · new card is `New` and due
immediately · first `Good` moves it to `Learning` with `reps = 1` and `stability > 0` · preview
intervals ordered `Again ≤ Hard ≤ Good ≤ Easy` and strictly increasing to `Easy` · stability grows
across six reviews and reaches `Review` · `Again` on a review card increments `lapses` and enters
`Relearning` · identical clock ⇒ identical result (determinism) · interval formatting.
*Creation & sources* — one card per word, `ensureFlashcards` idempotent, duplicate row rejected by
the unique index · `nothing eligible → null` · `new` / `favorites` / `list` / `difficult` / `entry`
filters · missing `listId` and unknown entry rejected · most-overdue queued first · `overdue`
excludes cards merely due today.
*Sessions* — full walk to `completed` with history rows · **second rating for the same card
rejected** · invalid rating rejected · exit keeps submitted reviews and blocks further answers ·
**scheduling + history survive a restart** · queue advances so a card cannot be answered twice.
*Statistics* — zeros for a new user · due/overdue/new/reviewed computed from real rows ·
retention = 2/3 after one Again + two Good · no fabricated history.
*Migration* — every migration applied, favourites/lists/notes/status survive a reopen, all four
review tables + indexes present, a later review **appends** rather than rewrites history,
dictionary/vocabulary untouched.

## 8. Files

**Created:** `src/core/srs/{fsrs,reviewTypes}.ts`, `src/data/repositories/reviewRepo.ts`,
`src/app/api/review/{route,sessions/route,sessions/answer/route}.ts`,
`src/modules/dictionary/ui/{ReviewDashboard,ReviewSession,reviewTypes}.tsx`,
`tests/spaced-repetition.test.ts`, `docs/foundation/13-flashcards-srs.md`.
**Modified:** `src/db/migrations.ts` (6), `src/db/schema.ts`, `src/modules/dictionary/ui/
{DictionaryPage,DictionarySearch,DictionaryEntryView}.tsx`.
**Dependencies added:** `ts-fsrs` (established FSRS implementation).

## 9. Known limitations

- **Single-user only** — one scheduling record per word, no profile concept.
- `review_logs.duration_ms` measures *reveal → rating* time, not thinking time; it is stored but
  not surfaced as a statistic because it is not a reliable measure.
- **Streak and retention** count whole local days; no timezone switching, and retention is a
  simple ratio (not FSRS's true-retention window with a leech filter).
- Sessions are capped at 200 cards; there is no per-session limit setting yet.
- No leech detection, no manual card scheduling, no undo of a submitted rating.
- `new`/`due`/`overdue` sources initialise scheduling rows for all saved words on first use, so
  "scheduled" equals "saved" after the first dashboard visit.
- Card fronts come from the saved vocabulary row; the **full dictionary entry** (extra senses,
  conjugation tables) is not fetched during review to keep cards light.
- The review UI is a client tab inside `/dictionary`; it has no dedicated route or sidebar entry.
- UI behaviour is verified by API/repository tests and code review — no browser test runner.
