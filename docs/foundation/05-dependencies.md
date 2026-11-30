# 05 — Technical Dependencies

**Nothing was installed in this task.** Existing `package.json` is unchanged.

## Already installed (and used)

| Package | Version | Role |
| --- | --- | --- |
| `next` | 16.4.6 | app framework, routing, server runtime |
| `react` / `react-dom` | 19.2.6 | UI |
| `drizzle-orm` | 0.45.2 | query builder (pg today, SQLite later — same API) |
| `pg` | 8.20.0 | PostgreSQL driver (dev/web) |
| `drizzle-kit` | 0.31.10 | schema push / migrations |
| `tailwindcss` + `@tailwindcss/postcss` | 4.1.17 | styling |
| `typescript`, `eslint`, `@types/*` | — | toolchain |

Installed but **unused**: `dotenv` (Next loads `.env` itself). Removal candidate, deferred.

---

## Essential — install when the work that needs them starts

| Need | Library | Install in | Why this one |
| --- | --- | --- | --- |
| **Validation** | `zod` | Phase A | Every API boundary and every settings/AI payload. Currently only transitive — not importable safely. |
| **Local DB** | `better-sqlite3` (+ `drizzle-orm` SQLite driver already in ORM) | Phase D | Synchronous, fast, zero-config, single file — correct choice for an offline single-user desktop app |
| **Migrations** | `drizzle-kit generate` / `drizzle-kit migrate` | Phase A | Reproducible schema history once modules share tables |
| **Desktop shell** | `electron`, `electron-builder` | Phase D | Windows packaging (NSIS), main process, native APIs |
| **IDs** | none — use `crypto.randomUUID()` | — | built into Node 22 and browsers |
| **State** | none initially — React state + repositories | — | add `zustand` only if prop-drilling actually hurts |

## Module-specific — essential *for that module*, not for the foundation

| Module | Need | Recommended | Notes |
| --- | --- | --- | --- |
| 1 Dictionary | dictionary data | **wordfrequency/`en-de` open dictionaries (CC-CEDICT-style), ECDICT, Wiktionary dumps** imported as a build step; optionally `dict.cc` export | Data is a *pipeline*, not an npm package. Import into `dictionary_*` tables. |
| 1 Dictionary | audio for words | Windows **Web Speech API** `speechSynthesis` (offline voices ship with Windows) | Zero dependency; upgrade to Azure/ElevenLabs TTS only if quality demands it |
| 2 Pronunciation | microphone capture | **`MediaRecorder` + `AudioWorklet`** (browser APIs, already in Electron) | no dependency; need explicit `session.setPermissionRequestHandler` in Electron main |
| 2 Pronunciation | playback | **Web Audio / `<audio>`** | no dependency |
| 2 Pronunciation | speech assessment | **Azure Speech SDK** (`microsoft-cognitiveservices-speech-sdk`) *or* offline **whisper.cpp / `@xenova/transformers`** | see risks — this is the largest open decision |
| 2 Pronunciation | German phoneme reference | `grapheme-to-phoneme` rules or a CMUdict-de style lexicon | needed for forced alignment fallback |
| 3 Writing | AI evaluation | thin adapter + `openai` SDK (or `@anthropic-ai/sdk`) behind `services/ai` | provider must be swappable; never import SDK in a module |
| 3 Listening | TTS for prompts | `speechSynthesis` (offline) | same as dictionary |
| 4 Textbook | PDF parsing | `pdfjs-dist` (text + layout) → fallback `pdf-parse` | `pdfjs-dist` also renders pages in the UI |
| 4 Textbook | EPUB parsing | `epub2` / `epubjs` or unzip + DOM parse | EPUB is a zip of XHTML |
| 4 Textbook | OCR (scanned books) | `tesseract.js` + `sharp` (deskew/denoise) | **optional**, large; only if scanned PDFs are in scope |
| 5 Grammar | none new | — | pure content + `core` logic |
| Shared | background tasks | in-process queue in Electron main (or `piscina` for CPU-bound OCR) | no Redis/BullMQ — that needs a server |
| Shared | SRS algorithm | implement SM-2 in `core/srs` | no library needed |
| Shared | date/time | native `Intl` + `Temporal`-lite helpers in `lib` | no `dayjs` unless formatting gets painful |
| Shared | icons | `lucide-react` | tree-shakeable, matches Tailwind |
| Testing | `vitest` + `@testing-library/react` | Phase A | `core` tests need no DOM; add later, not now |

## Explicitly rejected (for now)

| Rejected | Why |
| --- | --- |
| PostgreSQL as shipped DB | cannot ship a server inside an installer |
| Tauri | forces rewriting all Node/server code into Rust |
| Prisma / Knex / Sequelize | Drizzle is already installed and is dialect-portable |
| Redis / RabbitMQ / BullMQ | implies a running server; kills offline |
| Redux / MobX | premature for a module-per-folder app |
| Firebase / Supabase | contradicts offline-first requirement |
| A UI kit (MUI, Ant, shadcn full set) | heavy; Tailwind + `ui/primitives` is enough and matches the existing styling setup |
