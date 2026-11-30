# Module 2 — Pronunciation Training (`src/modules/pronunciation/`)

Record the learner speaking a target phrase, play it back, compare against a reference, show
per-phoneme feedback.

**Owns:** drill UI, target phrase selection, attempt submission, feedback rendering.
**Does not own:** microphone capture or playback (`@/services/audio`), speech scoring
(`@/services/ai/speech`), attempt persistence (`@/data`).

**Hard dependencies:** Phase D desktop shell (mic permission), `services/audio`, an assessment
provider decided in Phase E — see `docs/foundation/07-risks.md` R3/R4.
**Imports allowed:** `@/core`, `@/data`, `@/services` (interfaces), `@/ui`, `@/lib`.
