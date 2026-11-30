# `src/modules/` — the five learning modules

One folder per module. **A module may not import another module.** Cross-module needs are solved
by (a) `src/core` shared types, or (b) a `src/services/*` capability. If two modules need the same
*data*, they both go through `src/data` repositories.

Each module owns this shape:

```
<module>/
├── README.md      this module's scope and public surface
├── ui/            module-private React components (never re-exported to other modules)
├── logic/         business logic; may import @/core and @/services/* interfaces
└── routes/        API route handlers (only if the module needs its own endpoints)
```

Modules are routed from `src/app/**` — `app/` is the only place that knows all five exist.
Deleting a module = deleting its folder + its entries in `app/`.
