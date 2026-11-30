# Module 3 — Writing & Listening Training (`src/modules/writing-listening/`)

Two exercise kinds that share one attempt system.

**Owns:** exercise presentation, submission handling, feedback display, revision flow.
**Does not own:** the `exercises` / `exercise_attempts` schema (shared, defined once in Phase F),
AI calls (`@/services/ai`), TTS/audio (`@/services/audio`).

**Reuses:** `exercises.kind = 'listening' | 'writing'`; vocabulary from Module 1 for
word-level hints; `core/scoring` for score normalisation.
**Imports allowed:** `@/core`, `@/data`, `@/services` (interfaces), `@/ui`, `@/lib`.
