"use client";

import { useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Menu } from "lucide-react";
import { cn } from "@/lib/cn";
import { IconButton } from "@/ui/primitives/IconButton";

export interface AppShellProps {
  /** Navigation content (Sidebar). Rendered as a rail when `collapsed`. */
  sidebar: ReactNode;
  /** Optional global top bar. When omitted, the bar only appears on small screens. */
  header?: ReactNode;
  children: ReactNode;
  /** Collapses the persistent sidebar to an icon rail on desktop widths. */
  collapsed?: boolean;
  navLabel?: string;
  className?: string;
}

/**
 * Main application frame: persistent sidebar (icon rail when collapsed), a
 * scrollable content region that occupies the remaining window, and an
 * optional top bar. The frame itself never scrolls — only the content does,
 * which is what makes it behave like a desktop window rather than a web page.
 */
export function AppShell({
  sidebar,
  header,
  children,
  collapsed = false,
  navLabel = "Main navigation",
  className,
}: AppShellProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <div
      className={cn("ds-root relative flex h-dvh overflow-hidden", className)}
      style={
        {
          "--app-sidebar-w": collapsed ? "var(--sidebar-w-rail)" : "var(--sidebar-w)",
        } as CSSProperties
      }
    >
      {/* Persistent desktop sidebar */}
      <aside
        aria-label={navLabel}
        className={cn(
          "absolute inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface md:flex",
          "w-[var(--sidebar-w)] md:w-[var(--app-sidebar-w)]",
          "transition-[width] duration-[var(--duration-base)] ease-[var(--ease-standard)]",
        )}
      >
        {sidebar}
      </aside>

      {/* Overlay drawer below md */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-black/55"
            onClick={() => setDrawerOpen(false)}
            aria-hidden
          />
          <aside
            aria-label={navLabel}
            className="absolute inset-y-0 left-0 flex w-[var(--sidebar-w)] flex-col border-r border-line bg-surface shadow-[var(--shadow-overlay)]"
          >
            {sidebar}
          </aside>
        </div>
      ) : null}

      <div className="flex h-dvh min-w-0 flex-1 flex-col md:pl-[var(--app-sidebar-w)]">
        <header
          className={cn(
            "flex h-[var(--header-h)] shrink-0 items-center gap-3 border-b border-line",
            "bg-canvas/92 px-4 backdrop-blur-sm",
            header ? "" : "md:hidden",
          )}
        >
          <span className="md:hidden">
            <IconButton
              icon={<Menu className="size-5" strokeWidth={2} />}
              label="Open navigation"
              onClick={() => setDrawerOpen((v) => !v)}
              tooltip={false}
            />
          </span>
          {header}
        </header>

        <main className="ds-scroll min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
