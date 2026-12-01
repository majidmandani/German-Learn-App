# 15 — Grammar Learning Interface (Task 12)

## 1. Grammar interface structure

```
src/app/(app)/grammar/page.tsx        thin route + metadata  →  module GrammarPage
src/modules/grammar/ui/
├── GrammarPage.tsx                   layout, level/category navigation, search, topic list
├── GrammarLesson.tsx                 lesson view + sentence-structure diagrams
```

`GrammarPage` layout: `PageHeader` (title, description, Module 5 badge) → search field →
two-column grid `[248px | content]`:

- **Left rail** — six CEFR levels (A1–C2) each showing `completed/total`, then the category list
  of the selected level with its own counts, then a level summary card.
- **Content** — topic list (or search results), each row showing name, level badge, category
  badge, **real progress badge**, German terminology line and the short description.

Selecting a level keeps `level` in state, selecting a category toggles it, and opening a topic
stores `selectedSlug` — so **returning to the list preserves both the level and the category**.
No route change, no page reload: everything is client state + `fetch`.

Lesson view (`GrammarLesson`) order: back button → progress control → overview (level, category,
difficulty, progress, name, German terms, description) → explanation → sentence diagram →
examples → common mistakes → related topics.

## 2. Search implementation

`GET /api/grammar?q=…` (250 ms debounce) searches **the whole curriculum** (level/category
filters are dropped while a query is active, so search is not silently restricted).

Matched against: topic **name**, `slug`, **short description**, **German terminology**
(`grammar_topics.german_terms`), the imported **English explanation**, and **example sentences**.

Ranking (SQL `CASE`): exact name = 0 → name prefix = 1 → name contains = 2 → everything else = 3,
then level/category/sort order. Results carry topic name, level, category, description, German
terms and progress.

Verified live against the imported dataset:

| Query | Results | Top result |
| --- | --- | --- |
| `Dative` | 6 | Dative and accusative distinctions (A2) |
| `Akkusativ` | 2 | Basic accusative case (A1) |
| `Wechselpräpositionen` | 1 | Two-way prepositions (Wechselpräpositionen) (A2) |
| `Subordinate clauses` | 5 | Subordinate clauses with weil, dass, wenn und obwohl (A2) |
| `Adjective declension` | 2 | Basic adjective declension (A2) |
| `Konjunktiv II` | 3 | Konjunktiv II (B1) |
| `word order` | 7 | Word order in subordinate clauses (A2) |

German terminology lives in `grammar_topics.german_terms`, written by the Task 11 import from
`GERMAN_TERMS` (curriculum **metadata** — concept labels only, never explanations), back-filled
by migration 8 (`ALTER TABLE … ADD COLUMN german_terms TEXT`, additive).

## 3. Lesson components

| Section | Behaviour |
| --- | --- |
| **Overview** | name, level, category, difficulty `n/5`, German terms, short description, progress control |
| **Explanation** | English text, then *When and why*, *Structure/formula*, *Conditions*, *Exceptions* **only when the source provides them**, plus source name + licence |
| **Sentence structure** | `SENTENCE_DIAGRAMS` for 5 word-order topics (see §4) |
| **Examples** | German sentence styled distinctly (accent rule, `lang="de"`), English translation on its own line, optional structural explanation, optional highlight; a source line states the licence |
| **Common mistakes** | incorrect (struck through, error) / correct (success) / explanation / rule reference; a note states that only recorded grammatical errors are shown — stylistic alternatives are not labelled as mistakes |
| **Related topics** | prerequisites ("Study these first") and other relations as clickable chips that open the target lesson |
| **Unavailable content** | when a topic has no explanation, examples or diagram: *"Content not available yet … nothing is shown rather than an unverified description"* |

Every section is hidden when it has no data.

## 4. Sentence structure visualizations

`SENTENCE_DIAGRAMS` (in `src/grammar/curriculum.ts`) maps five topics to labelled slot sequences:

- `basic-sentence-structure` — Subject → **Finite verb** → Object/removal (verb in position 2)
- `subordinate-clauses` — Subject → Objects/adverbials → **Finite verb** (verb-final)
- `word-order-subordinate` — Conjunction → Subject → Objects → **Finite verb**
- `separable-verbs` — **Prefix** → Subject → Objects → **Verb stem**
- `time-and-place-expressions` — Subject → **Verb** → Time → Manner → Place

Each slot is colour-coded by role (subject / finite verb / object / prefix / adverbial). The
diagrams are **data, not prose**, and each one only restates the rule already recorded as that
topic's own scope, so a diagram cannot contradict its lesson. Topics without a diagram render
none. A structural assertion in the tests requires every diagram to contain a verb slot.

## 5. Progress tracking

- Stored in the existing **`learning_progress`** table (`module = 'grammar'`,
  `activity_type = 'topic'`, `subject_id = topic slug`) via `progressRepo.upsert` — no new table,
  no new mechanism, consistent with Task 01/05.
- Statuses: `not_started | in_progress | completed` (the canonical set already used everywhere).
- Explicit `Select` control on the lesson; `completed` stamps `completed_at`, moving back clears it.
- **Opening a lesson never changes progress** (asserted by a test) and nothing is ever marked
  mastered automatically.
- Level and category rails show real `completed/total` counts; there are **no percentages**.

## 6. Files

**Created (4):** `src/grammar/grammarTypes.ts`, `src/data/repositories/grammarRepo.ts`,
`src/app/api/grammar/route.ts`, `src/app/api/grammar/topic/route.ts`,
`src/modules/grammar/ui/{GrammarPage,GrammarLesson}.tsx`, `tests/grammar-interface.test.ts`,
`docs/foundation/15-grammar-interface.md`.
**Modified (4):** `src/db/migrations.ts` (8 — `german_terms`), `src/db/schema.ts`,
`src/grammar/curriculum.ts` (`GERMAN_TERMS`, `SENTENCE_DIAGRAMS`), `src/grammar/import.ts`
(terminology import + back-fill).
**Route file `src/app/(app)/grammar/page.tsx` unchanged** — it already pointed at the module's
`GrammarPage`, which Task 12 replaced with the real implementation.
**Dependencies added:** none.

## 7. Test results

`npx vitest run` → **10 files, 243 tests, all passing**. New `tests/grammar-interface.test.ts`
(**30 tests**):

*Navigation data* — all six levels with counts summing to 85 · only the selected level's
categories · level/category topic filtering · curriculum order without a search.
*Search* — exact name ranks first · English partial terms · **German terms (`Akkusativ`,
`Wechselpräpositionen`, `Konjunktiv II`)** · matches inside imported explanation text ·
case-insensitive incl. German characters · no-result and blank queries · every result carries
level/category/description.
*Lesson* — unknown slug → `null` · explanation with `CC BY-SA` attribution · structure-only topic
reports no explanation · German examples keep their English translation and survive ä/ö/ü/ß ·
German terminology present · prerequisites resolve to **existing lessons** · common mistakes with
rule reference · examples stay attached to their own topic.
*Diagrams* — only word-order topics have one · every diagram has labelled slots, valid roles and
at least one verb slot.
*Progress* — starts `not_started` · completed counts on the level · revert clears the count ·
**persists across a restart** · opening does not write progress · unknown topic rejected.
*Migration* — schema 8/8, dictionary rows preserved across reopen, `german_terms` populated,
example/mistake tables present.

## 8. Known content gaps

1. **51/85 topics have no explanation** — no licence-verified source maps to them; the lesson
   shows the "Content not available yet" state instead of invented text.
2. **82/85 topics have no examples** (only `sein-und-haben`, `modal-verbs`, `separable-verbs`)
   — the dictionary source carries sentences only for lexical entries.
3. **No common mistakes in the dataset** — the section is implemented but currently hidden
   everywhere, because no licensed learner-error source exists.
4. **`whenWhy`, `formula`, `conditions`, `exceptions`, `germanTerminology` on explanations are
   `NULL`** — Wikipedia's introductory sections do not provide structured rules, so those blocks
   never render rather than showing placeholder text.
5. **Only 5 word-order topics have diagrams**; other topics show no structure visualisation.
6. English Wikipedia intros are summaries, not pedagogical lessons — a licensed grammar reference
   would improve them substantially.
7. No exercises, no mastery calculation, no per-topic time tracking yet (Task 13+).
8. UI behaviour verified through API/repository tests and code review — no browser test runner.
