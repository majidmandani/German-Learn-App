# `src/core/` — pure domain logic

Rules and maths that decide *what is correct*, with zero knowledge of where they run.

**Allowed:** other `core` files, plain TypeScript.
**Forbidden:** React, Drizzle, `@/db`, `node:*`, `electron`, `fetch`, `Date.now()` passed implicitly
(take `now` as an argument — it makes SRS and progress tests deterministic).

Planned contents:
- `srs/` — SM-2 scheduling: `schedule(card, grade, now) -> next card state`. Pure function.
- `progress/` — status/percent transitions for `entity_progress`, completion rules.
- `scoring/` — attempt scoring, phoneme-score aggregation, writing score normalisation.
- `types/` — domain enums shared by all five modules (`ExerciseKind`, `LangPair`, `ProgressStatus`, …).

This folder is the only one that gets a fast, dependency-free unit test suite.
