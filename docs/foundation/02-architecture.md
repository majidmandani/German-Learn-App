# 02 — Architecture Evaluation

## Verdict

The current architecture is a **fine web starter and a poor desktop application**. It is suitable
as the *UI host* of the future product, and unsuitable as its *runtime and data layer*.

Nothing is rewritten in Task 01. The changes below are sequenced into the development plan and
must land before the modules that need them.

## What already fits the requirements

| Requirement | Why the current stack works |
| --- | --- |
| Five independent learning modules | App Router + a `src/modules/<name>/` folder gives each module its own routes, logic and tests with no cross-imports |
| AI provider integration | Route handlers already exist as the place to keep provider keys server-side |
| Persistent user progress | Drizzle is already wired; adding tables is mechanical |
| Local database storage | Drizzle is dialect-agnostic — SQLite uses the exact same query builder |
| PDF/EPUB processing, background tasks | Route handlers run in Node, where file and worker APIs are available |
| Offline functionality | Everything above can run entirely on the machine with no network |

## What does **not** fit — and why

### A. PostgreSQL cannot ship inside a Windows installer
An offline desktop app cannot require the user to install and run a PostgreSQL server. Postgres
is also overkill for single-user local storage.

**Required change:** SQLite (`better-sqlite3`) as the *shipping* database, reached through the same
Drizzle API. PostgreSQL stays available for development/CI if desired.

**Why not now:** `src/db/index.ts` exports a working `db`. Changing it before there is a desktop
target, a single table, or a single query would be a rewrite without a technical reason. The
seam is introduced together with the Electron shell (Phase D of the plan).

### B. There is no desktop runtime
Next.js needs a Node server; a browser cannot open microphones to the filesystem or write audio
files. A desktop app needs a process that owns the OS.

**Required change:** an **Electron** shell.
- *Main process:* hosts the Next.js server (or a static export over a custom protocol), owns the
  SQLite connection, the file system, microphone permissions, and background workers.
- *Preload/bridge:* exposes a narrow, typed API (`window.desktop.*`) for save-file, read-file,
  audio device list, app paths, auto-update.
- *Renderer:* the existing Next.js UI, unchanged.

**Why Electron and not Tauri:** Tauri's renderer is a system webview with no Node runtime, so the
existing route handlers and `pg`/`better-sqlite3` code would have to be moved out of the app into
Rust. That is a rewrite. Electron reuses 100% of the current code; Tauri reuses maybe 60%.

**Why not now:** there is no UI, no module, and no native API usage yet — a shell would have
nothing to wrap.

### C. Server-only code is one careless import away from the renderer bundle
`src/db/index.ts` imports `pg`. If `src/modules/dictionary/...` ever imports `@/db` directly,
the renderer bundle breaks (or silently pulls Node code into the browser).

**Required change:** a hard import rule, documented in `03-folder-structure.md`:
`src/core/**`, `src/ui/**` and `src/modules/*/**` never import `@/db` or `node:*`.
Data access goes through `src/data/**` (server-only). This costs nothing now and prevents the
single most common failure mode of this architecture later.

### D. Page render is coupled to database availability
`src/app/page.tsx` runs `select 1` while rendering. Offline-first means the UI must render with
no database and no network.

**Required change (later):** pages read through repositories that fail soft; the health check
stays as a diagnostic endpoint, not a render dependency.

### E. No migrations directory
`drizzle-kit push` is fine for prototyping but is not a reproducible schema history. Once five
modules depend on shared tables, unversioned schema changes become dangerous.

**Required change:** switch to generated migration files (`drizzle-kit generate` + `migrate`) at
the first real schema commit.

## Resulting architecture (target)

```
┌────────────────────────── Electron shell ──────────────────────────┐
│  main process: next host · sqlite · fs · mic · workers · updater   │
│  preload: typed window.desktop bridge                              │
│  renderer: Next.js UI                                             │
│  ┌──────────── UI (src/ui, src/app) ────────────┐                  │
│  │  modules: dictionary · pronunciation ·       │                  │
│  │  writing-listening · textbook · grammar      │                  │
│  └───────────────┬──────────────────────────────┘                  │
│                  │  calls only                                    │
│  ┌───────────────▼──────────────────────────────┐                  │
│  │ services: ai · audio · documents · tasks     │  (interfaces)    │
│  ├──────────────────────────────────────────────┤                  │
│  │ data: drizzle repositories (server-only)     │                  │
│  ├──────────────────────────────────────────────┤                  │
│  │ core: pure domain rules, no I/O             │                  │
│  └──────────────────────────────────────────────┘                  │
└─────────────────────────────────────────────────────────────────────┘
```

Every arrow points downward. `core` knows nothing about React, Drizzle, Electron, or the network.
