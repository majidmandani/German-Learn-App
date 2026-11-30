# `src/ui/` — design system

The complete visual foundation. Modules import from the barrel `@/ui` only — never from a
component file directly — so there is exactly one implementation of every control.

```
src/ui/
├── theme.css        design tokens: color · typography · spacing · radius · shadow · motion
├── index.ts         public surface (the only import path modules should use)
├── primitives/      controls, surfaces, feedback (Button, Input, Select, Tabs, Modal, …)
├── layout/          app frame & page structure (AppShell, PageContainer, Section, …)
└── learning/        presentation-only learning elements (WordDisplay, IpaDisplay, …)
```

## Rules

1. **Tokens, never literals.** A component must not contain a hex value, a bespoke font size or
   an arbitrary spacing number. If a value is needed, add it to `theme.css` first.
2. **No business logic.** Components take values and callbacks; they never fetch, never call a
   service, never know what a vocabulary word *is*.
3. **No module imports.** `src/ui` must not import from `src/modules`, `src/data` or `@/db`.
4. **Every interactive element ships all states**: default, hover, focus, active, disabled, plus
   selected/error/loading where they apply. Focus is a visible 2px accent outline.
5. **One icon library** — `lucide-react`, 24px grid, 1.8–2px stroke. No emoji as icons; icon-only
   buttons must pass a `label` (rendered as a tooltip).
6. **Dark theme only** for now; `color-scheme: dark` is set so native controls match.

## Token reference (Task 02 palette)

| Group | Tokens |
| --- | --- |
| Surfaces | `canvas` `surface` `panel` `surface-hover` `line` `line-strong` |
| Accents | `accent` `accent-strong` `accent-secondary` |
| Text | `ink` `ink-soft` `ink-muted` `ink-disabled` |
| Semantic | `success` `warning` `error` `info` |
| Type | `text-display` `text-title` `text-heading` `text-body` `text-meta` `text-label` `text-button` `text-vocab` `text-ipa` |
| Fonts | `font-sans` (German glyphs) · `font-phonetic` (IPA) |

Two values were adjusted from the supplied palette for contrast, both documented inline in
`theme.css`: `ink-muted` lightened to `#8e9cac` (was `#778596`, 3.35:1 on card surfaces) and
`line-strong` added for interactive control boundaries (spec `line` measures 1.59:1 on `surface`).

## Preview

`/dev/design-system` renders every token and component. It is an internal development reference,
not a module, not a dashboard, and is not linked from application navigation.
