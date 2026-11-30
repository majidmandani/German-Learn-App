# Module 1 — Dictionary & Vocabulary (`src/modules/dictionary/`)

German↔English / English-German dictionary, plus the learner's personal vocabulary.

**Owns:** search (headword, fuzzy, reverse direction), entry/sense/example presentation,
adding words to vocabulary, own glosses, launching a review session from `srs_cards`.
**Does not own:** the SRS algorithm (`core/srs`), progress recording (`src/data` repositories).

**Content source:** imported open dictionary data — a build/import pipeline writing into
`dictionary_entries` / `dictionary_senses` / `dictionary_examples`. No hand-written fake entries.

**Planned API surface:** `logic/search.ts`, `logic/vocabulary.ts`; routes under `routes/`.
**Imports allowed:** `@/core`, `@/data`, `@/ui`, `@/lib`.
