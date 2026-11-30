# `src/data/` — persistence (server-only)

The **only** folder besides `src/db` allowed to import Drizzle/`@/db`/`node:*`.

- One repository file per aggregate: `dictionaryRepo.ts`, `progressRepo.ts`, `srsRepo.ts`,
  `exerciseRepo.ts`, `textbookRepo.ts`, `settingsRepo.ts`, `activityRepo.ts`.
- Repositories accept and return **domain objects** (plain, validated with zod), never Drizzle row
  types — so a schema change touches this folder and nowhere else.
- No business rules here. Scheduling, scoring and status transitions live in `@/core`.
- No React. Callers are route handlers and (later) the Electron main process.

`src/db/` stays the connection + schema entrypoint; `src/data/` is the query layer on top of it.
