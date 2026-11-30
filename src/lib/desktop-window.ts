/**
 * Desktop window profile for the Electron shell (Phase D of the Task 01 plan).
 *
 * No desktop runtime exists in this repository yet, so nothing imports this
 * file today. It is recorded as code — rather than in a document — so the
 * window behaviour is decided exactly once and the Electron main process
 * consumes the same values the responsive layout is designed around:
 *
 *   minWidth 1024  → the persistent sidebar is always visible at this width,
 *                    below it the shell switches to the overlay drawer.
 *   minHeight 640  → sidebar identity bar + page header + two content blocks
 *                    fit without clipping.
 *   backgroundColor matches the `canvas` token (#171c24) in src/ui/theme.css so
 *                    the window never flashes a light frame on startup.
 */
export const DESKTOP_WINDOW = {
  width: 1440,
  height: 900,
  minWidth: 1024,
  minHeight: 640,
  show: true,
  autoHideMenuBar: true,
  backgroundColor: "#171c24",
  titleBarStyle: "default",
  webPreferences: {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: true,
  },
} as const;
