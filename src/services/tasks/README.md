# `services/tasks` — background jobs

In-process, **resumable** job runner living in the Electron main process (Node), not in the
renderer and not on a server — no Redis, no BullMQ (offline requirement).

- Jobs are rows first (`import_jobs` / job records): `status`, `stage`, `progress`, `error`.
- **Every job is restartable**: on app launch, any job left `running` is re-queued from its
  recorded stage (Windows suspends/kills processes — R7).
- CPU-bound work (OCR, bulk parsing) goes to a worker thread (`piscina`) so the UI never blocks.
- Progress is reported as data; UI subscribes through `@/data` repositories.

Used first by dictionary import (Phase C) and textbook import (Phase G).
