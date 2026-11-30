# `src/lib/` — shared utilities

Small, boring, dependency-light helpers with no business rules.

- `config.ts` — the **single** place that reads `process.env` (server-side). Exposes typed,
  zod-validated config; nothing else touches `process.env`.
- `id.ts` — `crypto.randomUUID()` wrapper.
- `time.ts` — date helpers taking an explicit `now`.
- `text.ts` — normalisation used by search (lowercasing, umlaut folding) — *mechanics* only;
  ranking/search strategy belongs to the dictionary module.
- `result.ts` — typed error helper used at service boundaries.

Forbidden here: anything that knows about vocabulary, grammar, exercises, or progress.
