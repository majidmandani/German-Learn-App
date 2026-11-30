# 08 — Local Database & Persistence (Task 05)

## Technology decision

**SQLite via `better-sqlite3` + Drizzle ORM**, replacing the PostgreSQL connection that came with
the starter template.

This is the change Task 01 pre-declared and reserved for exactly this moment
(`docs/foundation/02-architecture.md`, "What does not fit — A"):

> *PostgreSQL cannot ship inside a Windows installer. An offline desktop app cannot require the
> user to install and run a PostgreSQL server. **Required change:** SQLite (`better-sqlite3`) as
> the shipping database, reached through the same Drizzle API. PostgreSQL stays available for
> development/CI if desired.*

Task 05 makes that requirement concrete — *"stored locally on the user's computer … in a dedicated
application-data directory … not inside the installation directory"* — which a client/server
RDBMS cannot satisfy: it has no single file to place in the app-data directory.

**What did not change:** Drizzle ORM (same query builder, same schema style), the repository
boundary from Task 01 (`src/data`), and the rule that UI never issues queries. `.env` still
carries `DATABASE_URL` for a PostgreSQL dev instance; the app ignores it.

| | |
| --- | --- |
| Engine | SQLite 3 (WAL journal, `foreign_keys = ON`, `busy_timeout = 5000`) |
| Driver | `better-sqlite3` (synchronous, no server, no network) |
| Schema | Drizzle, `src/db/schema.ts` |
| Migrations | hand-authored ordered SQL + custom runner, `src/db/migrations.ts` |

## Database location

Resolved by `src/db/path.ts`, never inside the project or install directory:

| Platform | Path |
| --- | --- |
| Windows | `%APPDATA%\Deutschwerk\deutschwerk.db` |
| macOS | `~/Library/Application Support/Deutschwerk/deutschwerk.db` |
| Linux | `$XDG_DATA_HOME/deutschwerk/deutschwerk.db` (default `~/.local/share/…`) |

Overrides: `DEUTSCHWERK_DB_PATH` (tests, CI, portable installs) and `APP_DATA_DIR` (Electron
`userData`, sandbox). WAL also produces `deutschwerk.db-wal` / `-shm` beside the file.

Large binaries — PDFs, EPUBs, audio recordings — are **never** stored in the database. Only
metadata and a `file_path` reference are stored (see `textbooks.file_path`).

## Schema and entities (migration 0001)

| Entity | Table(s) | Notes |
| --- | --- | --- |
| User settings | `settings` | key/value, JSON-encoded values. Holds `app.language`, `app.theme`, `learning.level`, `learning.dailyGoalMinutes`, `audio.*`, `ai.provider`/`ai.model`. **No API secrets.** |
| Vocabulary | `vocabulary`, `vocabulary_meanings`, `vocabulary_examples` | headword (German, article, type, plural, IPA, favorite, notes, status, source) with 1–N meanings and 1–N examples, cascade delete |
| Learning progress | `learning_progress` | module, activity type, subject id, status, score, time spent, attempt count, completed_at |
| Learning activity | `learning_activity` | chronological event feed (module, activity type, subject, title, detail, occurred_at) |
| Textbook library | `textbooks`, `textbook_chapters`, `textbook_lessons`, `textbook_bookmarks`, `textbook_notes` | metadata + structure + reader annotations; `processing_status` for the future importer |
| Exercise history | `exercise_history` | type, module, user answer, expected answer, evaluation, score, attempt_at |
| Migrations | `schema_migrations` | version, name, checksum, applied_at |

Indexes exist on every frequently queried field: `vocabulary(german)`, `vocabulary(learning_status)`,
`learning_activity(occurred_at)`, `learning_activity(module, occurred_at)`,
`exercise_history(attempt_at)`, `exercise_history(module, attempt_at)`,
`learning_progress(module, activity_type)`, `textbooks(processing_status)`, plus parent/child
joins for meanings, examples, chapters, lessons, bookmarks and notes.

## Repository structure

```
src/db/
├── path.ts        OS application-data resolution
├── errors.ts      typed, non-sensitive error classes
├── migrations.ts  ordered SQL + transactional runner + schema version
├── schema.ts      Drizzle table definitions
└── index.ts       connection singleton, init, withTransaction()

src/data/repositories/
├── shared.ts        id/time generation, input validation, LIKE sanitising
├── settingsRepo.ts  get / set / getAll / remove
├── vocabularyRepo.ts create (headword + meanings + examples in one tx), getById, list, search, update, remove, count
├── progressRepo.ts  upsert (accumulates time & attempts), getBySubject, listByModule, update
├── activityRepo.ts  add, listRecent, count, countByModule
├── textbookRepo.ts  create, getById, list, updateStatus, remove, addChapter, listChapters, listLessons, bookmarks, notes
└── exerciseRepo.ts  create, getById, listRecent, listByModule, count
```

**Naming:** `create` / `getById` / `list…` / `update` / `remove` / `count`.
**Missing records:** `getById` returns `null` (never throws); `update`/`updateStatus` throw
`NotFoundError`; `remove` returns `false` when nothing existed.
**Validation:** every input passes through `requireString` / `requireEnum` /
`optionalNonNegativeNumber` → `ValidationError` before any write.
**Transactions:** `withTransaction()` in `src/db/index.ts` — commits on success, rolls back on any
error, joins an open transaction when nested, and is re-entrancy safe. Used by vocabulary,
progress and textbook writes.

## Migration strategy

1. Migrations live in `src/db/migrations.ts` as `{ version, name, sql }`, ordered.
2. `runMigrations()` creates `schema_migrations`, then for each not-yet-applied migration:
   `BEGIN` → SQL → record version + SHA-256 checksum → `COMMIT`.
3. Any failure → `ROLLBACK`, `MigrationError` thrown, **nothing recorded**, database unchanged.
4. Re-running is a no-op, so **existing user data is never dropped or rewritten** — no statement
   in any migration uses `DROP`/`DELETE`/`ALTER … DROP`.
5. A migration whose SQL changed after it was applied is detected by checksum and **skipped**
   with a warning rather than re-executed (safer than rewriting a live database).
6. Future tasks append `{ version: 2, … }`. Tables are created with `IF NOT EXISTS`.

Logs: `[db] applying migration N (name)` and `[db] applied migration N (name) in Xms`.

## Startup integration

`getDb()` → `initializeDatabase()` opens the file, applies pending migrations and caches the
singleton. It runs lazily on first database access, so the schema is guaranteed to exist before
any repository executes and **build-time rendering never touches the user's data**.
Failures throw `DatabaseInitializationError` with a message that contains **no filesystem path**;
full detail goes to the server log only.

The `/api/health` endpoint now reports `{ open, schemaVersion, file }`.
The Dashboard route is `force-dynamic` so statistics are read live rather than baked at build time.

## Data safety

- All writes go through Drizzle's parameterised query API — no string interpolation of user input.
- LIKE search terms are stripped of `%`, `_` and `\` before matching.
- No API keys are stored; `settings` only holds `ai.provider` / `ai.model`.
- Initialization is non-destructive; upgrades never delete rows.
- A corrupted or unwritable location fails closed with a typed error instead of silently creating
  a database somewhere else.
- Error messages are validated by test: they must not contain the filesystem path.

## Tests

`npx vitest run` → **3 files, 49 tests, all passing** (temporary DBs in `os.tmpdir()`, never the
real user database; each file runs in its own process).

| Area | Coverage |
| --- | --- |
| Initialization | file created, all 13 tables, indexes, schema version, idempotent re-init, inaccessible location |
| Persistence | data survives restart and repeated restarts without duplicating migrations |
| Migrations | re-run preserves rows, never drops tables, failing migration rolls back and is unrecorded |
| Transactions | commit, full rollback of multiple writes, nested calls join the outer transaction |
| Error handling | typed errors, no filesystem path leaked |
| Repositories | create/read/update/delete, search by headword and meaning, missing records (`null`/`NotFoundError`/`false`), invalid input (`ValidationError`), cascade delete, progress accumulation, settings JSON round-trip |
| Related data | vocabulary + meanings + examples written together; textbook → chapters → lessons → bookmarks/notes cascade |
| Dashboard | zeros on an empty database, real counts after seeding, level from settings, study-time sum, streak from consecutive days, activity mapping, identical statistics after restart |

## Known limitations

- `better-sqlite3` is synchronous: queries block the event loop while they run. Acceptable for a
  single-user local app at these sizes; a worker thread is the escape hatch if imports ever make
  this noticeable.
- No backup/restore, no FTS index, no cloud sync — all deliberately out of scope for Task 05.
- Settings validation is structural (type/length), not schema-typed per key.
- Streak calculation loads up to 400 distinct activity days; beyond that it stops counting.
- `DATABASE_URL` in `.env` is now unused by the application (kept for a PostgreSQL dev instance).
- Vitest has no `package.json` script (package.json is not edited directly); run `npx vitest run`.
