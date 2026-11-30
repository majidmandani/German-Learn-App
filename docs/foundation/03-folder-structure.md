# 03 — Folder Structure

The skeleton directories below **already exist in `src/`**, each with a README stating its
responsibilities and import rules. No code was placed in them.

```
src/
├── app/                      # Next.js entry: routes, layouts, API handlers   [EXISTS — untouched]
├── db/                       # Drizzle connection + schema entrypoint         [EXISTS — untouched]
│
├── core/                     # PURE DOMAIN LOGIC. No React, no I/O, no Drizzle, no Node APIs.
│   │                         #   rules: SRS scheduling, scoring, progress maths, validation
│   ├── progress/             #   learning-progress domain rules
│   ├── srs/                  #   spaced-repetition scheduling (pure function of state + now)
│   └── types/                #   shared domain types / enums
│
├── modules/                  # THE FIVE LEARNING MODULES. Each is self-contained.
│   ├── dictionary/           #   1. DE↔EN / EN↔DE dictionary + vocabulary
│   ├── pronunciation/        #   2. pronunciation training
│   ├── writing-listening/    #   3. writing & listening training
│   ├── textbook/             #   4. interactive textbook library
│   └── grammar/              #   5. grammar & sentence construction
│   └── <name>/
│       ├── ui/               #     module-private components (NOT exported)
│       ├── logic/            #     module business logic, imports @/core only
│       └── routes/           #     (only if it needs its own API surface)
│
├── services/                 # CROSS-MODULE CAPABILITIES behind plain interfaces
│   ├── ai/                   #   provider-agnostic chat/embed/assess client + adapters
│   ├── audio/                #   playback, recording, device enumeration, TTS
│   ├── documents/            #   PDF/EPUB import, text extraction, OCR
│   └── tasks/                #   background job queue (import, batch scoring)
│
├── data/                     # SERVER-ONLY. Drizzle queries, one file per aggregate.
│   │                         #   repositories return domain objects, never Drizzle rows
│   └── ...
│
├── ui/                       # SHARED presentational components + design tokens
│   ├── primitives/           #   button, input, dialog, list, skeleton
│   └── ...
│
└── lib/                      # SHARED UTILITIES. No business rules.
    ├── config.ts             #   the ONLY file that reads process.env
    ├── id.ts / time.ts / ... #   tiny helpers
    └── ...
```

## Import rules (the part that actually keeps it maintainable)

| From \ To | `core` | `ui` | `modules/*/logic` | `services` | `data` | `db` | `node:*` / `electron` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `src/app/**` | ✅ | ✅ | ✅ | ✅ (server only) | ✅ (server only) | ✅ | ✅ |
| `src/modules/*/ui` | ✅ | ✅ | ❌ other modules | ❌ | ❌ | ❌ | ❌ |
| `src/modules/*/logic` | ✅ | ❌ | ❌ other modules | ✅ interfaces | ❌ | ❌ | ❌ |
| `src/services/**` | ✅ | ❌ | ❌ | ✅ same dir | ✅ | ✅ | ✅ |
| `src/data/**` | ✅ | ❌ | ❌ | ❌ | ✅ | ✅ | ✅ |
| `src/core/**` | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `src/ui/**` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |

Three consequences worth stating explicitly:

1. **A module can be deleted by deleting one folder.** It may only have been imported by `app/`
   routes.
2. **`core` is testable without a database, a browser, or a network.** SRS and scoring tests run
   in milliseconds.
3. **Electron-specific code lives only in `services/**` and `data/**`.** Swapping the desktop shell
   later does not touch modules or UI.

## Why not go further

No DI container, no `usecases/` layer, no event bus, no `abstractions/` folder. Modules talk to
`services` through plain TypeScript interfaces defined next to the implementation. Add a second
implementation (e.g. a fake AI provider for tests) before adding any framework.
