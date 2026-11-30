# Module 5 — Grammar & Sentence Construction (`src/modules/grammar/`)

Grammar topics A1–C1, rules, sentence patterns, and practical sentence building.

**Owns:** topic browsing, pattern-slot builder, grammar exercises.
**Does not own:** a second exercise system — it **reuses** `exercises` / `exercise_attempts`
from Phase F; pattern content lives in `grammar_topics` / `grammar_rules` / `sentence_patterns`.

**Sequencing:** built after Module 4 (authentic example sentences come from imported textbooks)
and Module 1 (vocabulary look-up inside patterns).
**Imports allowed:** `@/core`, `@/data`, `@/services` (interfaces), `@/ui`, `@/lib`.
