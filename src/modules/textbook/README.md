# Module 4 — Interactive Textbook Library (`src/modules/textbook/`)

Import PDF/EPUB, build a section tree, read it interactively, track reading position.

**Owns:** library browsing, reader UI, section navigation, reading-position writes.
**Does not own:** parsing (`@/services/documents`), import jobs (`@/services/tasks`),
binary storage (`assets`), textbook content tables (schema-level, Phase G).

**Sequence:** EPUB first (structured XHTML, cheap), PDF second, OCR only if scanned books are
confirmed in scope. Never blocks other modules — it is the most independent of the five.
**Imports allowed:** `@/core`, `@/data`, `@/services` (interfaces), `@/ui`, `@/lib`.
