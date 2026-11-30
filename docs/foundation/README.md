# Task 01 — Development Foundation

Deliverables for the foundation task. Nothing in this folder is executable code; it is the
agreed technical baseline that Task 02+ builds on.

| Doc | Contents |
| --- | --- |
| [01-repository-analysis.md](./01-repository-analysis.md) | What the repository actually is, verified from source |
| [02-architecture.md](./02-architecture.md) | Evaluation of the current architecture + the changes required, with reasons |
| [03-folder-structure.md](./03-folder-structure.md) | Proposed modular folder structure (skeleton already created under `src/`) |
| [04-data-architecture.md](./04-data-architecture.md) | Proposed entities and relationships — **no tables created yet** |
| [05-dependencies.md](./05-dependencies.md) | Essential vs. future dependencies — **nothing installed yet** |
| [06-development-plan.md](./06-development-plan.md) | Build sequence for the 5 modules + shared systems, with dependencies |
| [07-risks.md](./07-risks.md) | Technical risks and mitigations |

## Summary of findings

The repository is **not** a desktop application. It is a minimal **Next.js 16 (App Router) +
React 19 + TypeScript** web starter with **PostgreSQL via Drizzle ORM**, containing six source
files total: a root layout, a single page, one health API route, a DB connection module, and an
empty schema entrypoint. There is no component library, no tests, no git history, no packaging
configuration, and no desktop shell of any kind.

## Decisions made

1. **Keep the stack, add a desktop shell later.** Next.js/React/TypeScript/Tailwind/Drizzle stays.
   A Windows desktop build is achieved by wrapping this application in **Electron** (main process
   hosts the app locally), not by rewriting it. Rationale in `02-architecture.md`.
2. **Local database = SQLite through the same Drizzle API.** PostgreSQL cannot ship inside a
   Windows installer. `src/db/index.ts` and `drizzle.config.json` stay untouched for now; a
   dialect-selection seam is introduced *when the desktop shell is added*, so existing code does
   not get rewritten.
3. **Strict layer boundaries enforced by folder, not by framework magic.** `src/core` and
   `src/ui` must never import server-only or Node-only modules; that single rule is what keeps
   the code portable between web, Electron renderer, and Electron main.
4. **No schema, no dependencies, no UI written in this task.** Only directories + documentation.

## What Task 02 should do

1. Create the first real Drizzle tables (dictionary + vocabulary + settings) in `src/db/schema.ts`
   and generate the initial migration.
2. Extract the DB connection behind a `createDb()` seam that can return either pg or SQLite.
3. Add `zod` as a direct dependency for input validation at API boundaries.
4. Build the app shell (navigation frame) — still with zero learning content.
