# 06 — Development Sequence

Ordering principle: **shared systems before modules, modules in order of infrastructure
dependency.** Each phase ends with a runnable app; no phase requires rewriting a previous one.

```
Phase A  Foundation hardening
   │
Phase B  Shared data & progress layer
   │
Phase C  ──► Module 1: Dictionary + Vocabulary + SRS        (no new infra)
   │
Phase D  Desktop shell + local SQLite seam                  (can run in parallel with C)
   │
Phase E  ──► Module 2: Pronunciation                        (needs audio + mic + Phase D)
   │
Phase F  ──► Module 3: Writing & Listening                  (needs audio, AI, Module 1 vocab)
   │
Phase G  ──► Module 4: Textbook library                     (needs file processing + tasks)
   │
Phase H  ──► Module 5: Grammar & Sentence construction      (needs Module 4 content + Module 1)
   │
Phase I  AI assistant, personalisation, polish              (needs all)
```

## Phase A — Foundation hardening *(next task)*
1. First real tables in `src/db/schema.ts` (dictionary + vocabulary + settings) + generated migration.
2. `createDb()` seam in `src/db` selecting pg vs SQLite by runtime (pg only for now).
3. Add `zod`; validate every API route body/query.
4. `vitest` + first tests for `core`.
5. Import rule lint (eslint `no-restricted-imports`) enforcing `03-folder-structure.md`.
6. **Still no dashboard, no learning content.**

## Phase B — Shared data & progress layer
1. Repositories in `src/data/` for `entity_progress`, `activity_log`, `settings`, `notes`, `bookmarks`.
2. `core/progress` rules (percent, status transitions) + `core/srs` (SM-2, pure).
3. `study_sessions` recording; `daily_stats` rollup job.
4. App shell: navigation frame with the five module slots — **empty routes, no fake content.**

## Phase C — Module 1: Dictionary & Vocabulary
*Depends on: A, B. No new external infra.*
1. Dictionary import pipeline (external dictionary dump → `dictionary_*` tables). Real data only.
2. Search API (headword + fuzzy + reverse direction), zod-validated.
3. Vocabulary add/remove, glosses, `srs_cards` creation.
4. Review queue UI driven by `core/srs`.

## Phase D — Desktop shell *(parallel track)*
*Depends on: A. Can be done alongside C.*
1. Electron main hosting the Next app; preload bridge (`window.desktop`).
2. SQLite swap via `createDb()`; `drizzle-kit generate` for schema history.
3. App data paths (`app.getPath('userData')`), mic permission handler, file dialogs.
4. `electron-builder` NSIS target; code signing decision.

## Phase E — Module 2: Pronunciation
*Depends on: B, D (mic + local files).*
1. `services/audio`: recorder (AudioWorklet), player, device enumeration, WAV encoding.
2. Attempt storage (`pronunciation_attempts` + `assets`).
3. Assessment adapter in `services/ai/speech` — **vendor decision made here** (see risks R3).
4. Feedback UI: waveform, per-phoneme colouring, replay-vs-model.

## Phase F — Module 3: Writing & Listening
*Depends on: B; listening needs E's audio service; writing needs AI adapter; both reuse C's vocabulary.*
1. `services/ai` provider abstraction + prompt templates (kept server-side).
2. Exercise/attempt tables; writing submission + revision chain.
3. Listening tasks using TTS audio (offline `speechSynthesis` first).
4. Evaluation results stored as `feedback_json`, never re-derived on render.

## Phase G — Module 4: Textbook library
*Depends on: B; independent of C–F.*
1. `services/documents`: file pick → parse (EPUB, then PDF) → section tree → `content_blocks`.
2. `services/tasks`: background import with `import_jobs` progress + cancellation.
3. Reader UI: section tree, reading position written to `entity_progress`.
4. Optional OCR track only if scanned books are confirmed in scope.

## Phase H — Module 5: Grammar & Sentence construction
*Depends on: H needs content from G (authentic examples) and vocabulary from C.*
1. `grammar_topics` / `rules` / `sentence_patterns` content authoring pipeline.
2. Pattern-slot builder + conjugation helpers in `core`.
3. Exercise generation reusing Phase F's `exercises` table (no new exercise system).

## Phase I — Cross-cutting AI assistant & personalisation
*Depends on: C–H.*
1. `ai_conversations` tutor; contextual "explain this sentence" hooks in every module.
2. Weak-area detection from `exercise_attempts` → daily plan.
3. Export/import of learner data, auto-update, onboarding.

## Dependency notes that prevent future rewrites
- **Audio service is built once (Phase E)** and reused by pronunciation, listening and textbook audio.
- **One exercise/attempt schema (Phase F)** is reused by grammar in Phase H — do not invent a
  second exercise system.
- **AI is a single adapter (Phase F)** so every later feature (assistant, scoring, hints) plugs in.
- **File import + background tasks (Phase G)** are the same machinery the dictionary import (Phase C)
  will use — build `services/tasks` in C if dictionary import proves slow.
