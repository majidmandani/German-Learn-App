import type { ReactNode } from "react";
import { AppFrame } from "./AppFrame";

/**
 * Route group layout: every destination under `(app)` shares one shell, so
 * navigating between sections swaps only the page content — the sidebar,
 * its state and the scroll region persist.
 */
export default function AppLayout({ children }: { children: ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
