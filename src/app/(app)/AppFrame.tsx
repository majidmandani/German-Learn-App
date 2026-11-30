"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/ui";
import { Sidebar } from "./Sidebar";

const STORAGE_KEY = "deutschwerk.sidebar.collapsed";

export interface AppFrameProps {
  children: ReactNode;
}

/**
 * Owns the shell's only state (sidebar collapse) and keeps it out of the
 * layout, the navigation config and the pages.
 */
export function AppFrame({ children }: AppFrameProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  // Read after mount so the server render and the first client render match.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") setCollapsed(true);
    } catch {
      /* storage unavailable — default state is fine */
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  return (
    <AppShell
      collapsed={collapsed}
      sidebar={
        <Sidebar
          collapsed={collapsed}
          pathname={pathname}
          onToggleCollapsed={toggleCollapsed}
        />
      }
    >
      {children}
    </AppShell>
  );
}
