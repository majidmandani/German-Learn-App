# 11 — Dictionary Entry Detail View (Task 08)

## 1. Entry page structure

`/dictionary` renders one client component, `DictionarySearch`, which owns both views so
returning restores the previous query, results and scroll position **without a reload**:

```
search view                          detail view
┌──────────────────────────────┐     ┌──────────────────────────────┐
│ search field + autocomplete  │     │ ← Back to results            │
│ recent chips                 │  →  │ Word header (card)           │
│ results list                 │     │ Pronunciation (card)         │
└──────────────────────────────┘     │ Meanings & translations      │
                                     │ Usage & register (if any)    │
                                     │ Grammar (if any)             │
                                     │ Synonyms & related (if any)  │
                                     │ Source attribution           │
                                     └──────────────────────────────┘
```

Section order puts the most important information (headword, article, POS, IPA) at the top and
collapses to a single column below `sm`; grammar tables are 3–4 columns wide so no horizontal
scrolling is needed, with a "Show all N forms" toggle instead of a wide table.

## 2. Components implemented

| Component | File | Responsibility |
| --- | --- | --- |
| `DictionaryEntryView` | `src/modules/dictionary/ui/DictionaryEntryView.tsx` | fetch, states (loading / ready / missing / error), header, pronunciation, meanings, usage, source footer |
| `EntryAudio` (private) | same file | `<audio>` bound to the source URL, play/pause, explicit failure message |
| `EntryGrammar` | `EntryGrammar.tsx` | POS-specific fields + conjugation and declension tables |
| `EntryRelations` | `EntryRelations.tsx` | synonyms / antonyms / family / related / hyponyms … as navigable chips |
| `SearchResultCard` | `SearchResultCard.tsx` | headword is now a button that opens the entry |
| `DictionarySearch` | `DictionarySearch.tsx` | view switching, deep links, URL sync |

All are presentation-only: **no SQL and no dictionary queries inside components** — they call
`GET`/`PATCH /api/dictionary/entry`.

## 3. Data fields supported

**Header** — headword, article + gender (nouns, shown prominently: *der/die/das*), part of speech,
CEFR (hidden — the source has none), frequency (hidden — not in the dataset), IPA, syllables,
stress (hidden — not stated), inflected-form relationship ("Base form of *Häuser*"), favourite,
add-to-vocabulary, personal note.

**Pronunciation** — IPA, syllables, audio button backed by the **source's own recording**
(Wikimedia Commons URL stored at import) with attribution; a plain "No audio recording is
available for this entry" message when `audio_url IS NULL`, and a visible error message if the
external file cannot be loaded. A `playbackRate` field is wired into the element for future slow
playback; no speed UI and no pronunciation assessment.

**Meanings** — every sense as a separate numbered item: definition, register/usage label, **all**
English translations, and that sense's own examples (linked by `senseId`, never mixed across
senses). Senses without a gloss or translation say so explicitly.

**Grammar by word type**
- *Noun*: article, gender, plural, genitive + declension rows (case × number × gender).
- *Verb*: infinitive, auxiliary, past participle, Präteritum, separable/reflexive (shown only when
  the source states them — otherwise "Not stated by the source") + conjugation tables grouped by
  tense/mood with person and number rows.
- *Adjective*: positive, comparative, superlative + declension rows with inflection class.
- *Other*: whatever plural/comparative/superlative fields exist.

Every conjugation and declension row comes from `dictionary_forms` (the source's own inflection
tables). A form is only labelled with a tense/case the source tagged — nothing is inferred.

**Usage** — aggregate of the source's register/region labels. Shown only when at least one sense
carries one. Collocations, government prepositions, required cases and "common mistakes" are
**not in the dataset** and are stated as such instead of being invented.

**Relations** — synonym, antonym, family (`derived`), related (includes compounds and
derivatives), hyponym, hypernym, coordinate, meronym, holonym. Each chip shows the German word,
its article and — resolved in one indexed pass — its part of speech. Chips are clickable **only
when the target lemma exists in the dataset**; unresolved words render as plain text rather than
dead links. Sections with no data are not rendered.

**Attribution** — source name, licence and attribution line in the footer.

## 4. Navigation integration

- Clicking a result headword → `openEntry(id)` sets local state and `history.replaceState`es
  `?entry=<id>` — **no navigation, no reload**, search state stays in memory.
- **Back to results** clears the selection and restores the previous query/results; the URL
  returns to `?q=<query>`.
- **Related words** call the same `openEntry`, so opening a relation replaces the current entry
  (and the back button still returns to the search).
- **Deep links:** `/dictionary?entry=…` opens the entry on load; `/dictionary?q=…` re-runs the
  search — so a restored or shared URL behaves like the original visit.
- **Missing/deleted entries:** a 404 from the API renders "This entry is no longer available"
  with a working *Back to results* action; a network failure renders an error callout with a
  retry path. Neither breaks the layout.

**Learner annotations** (favourite / add-to-vocabulary / note) are stored in the Task 05
`vocabulary` table, keyed by headword — deliberately separate from the licensed dictionary rows.
Meanings written into that row come from the dictionary's own translations, never generated.

## 5. Test results

`npx vitest run` → **6 files, 134 tests, all passing** (temporary databases, real Task 06
fixture records). New `tests/dictionary-entry.test.ts` (18 tests):

opening the exact selected entry · missing id → `null` · multiple meanings kept separate with
their own translations · examples linked to the correct sense · noun grammar (article/gender/
plural/genitive/IPA) · verb grammar + conjugation table containing the source's *spiele*/*spielt* ·
adjective comparative/superlative + declension with `nominative` rows · IPA/syllables present and
**stress/CEFR asserted to be null** (not invented) · audio is a real `https://` Wikimedia URL ·
every entry's audio is either a real URL or absent · relations resolve to openable entries ·
source attribution preserved · learner state initial / favourite round-trip / note save+clear /
no duplicate vocabulary row / unknown entry rejected.

UI-level behaviour (back preserving the query, deep links, responsive layout) is exercised through
the data contract and code review — there is no browser test runner in this project.

## 6. Files

**Created:** `src/dictionary/{entry,entryTypes}.ts`,
`src/app/api/dictionary/entry/route.ts`,
`src/modules/dictionary/ui/{DictionaryEntryView,EntryGrammar,EntryRelations}.tsx`,
`tests/dictionary-entry.test.ts`, `docs/foundation/11-dictionary-entry.md`.
**Modified:** `src/modules/dictionary/ui/{DictionarySearch,SearchResultCard}.tsx`
(view switching, `onOpen`, `POS_LABELS` export).
**Dependencies added:** none.

## 7. Known dataset limitations

- **No CEFR and no frequency** — those header badges never render.
- **No stress information** — the source does not state it; the field stays empty.
- **No collocations, government prepositions, required-case lists or "common mistakes"** —
  absent from German Wiktionary's structured extraction; the Usage section says so.
- **No compound-specific relation** — compounds appear under `related` because that is how the
  source records them; they are not derived by string matching.
- **Audio is an external Wikimedia Commons URL**, so playback needs network access. Offline
  playback would require downloading the files (deferred).
- **Some related words are unresolved** (target lemma not among the 60k imported entries) and are
  therefore displayed but not clickable.
- **Multi-word English phrases** still do not search (Task 07 limitation) — they cannot be reached
  from search, only via a direct `?entry=` link.
- Conjugation/declension tables show only the forms the source tagged; entries whose inflection
  table was a template artifact render no table at all rather than an invented one.
