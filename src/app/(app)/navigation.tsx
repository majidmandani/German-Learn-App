import type { ComponentType } from "react";
import {
  BookOpen,
  Headphones,
  Languages,
  LayoutDashboard,
  Library,
  Mic,
  PenLine,
  Settings,
} from "lucide-react";

type NavIcon = ComponentType<{ className?: string; strokeWidth?: number }>;

export interface NavItem {
  id: string;
  /** Route path. Segments live in `src/app/(app)/`. */
  href: string;
  label: string;
  icon: NavIcon;
  /** Short line used by tooltips and screen readers. */
  description: string;
  /** True when the item sits in the footer (Settings). */
  footer?: boolean;
}

/** Landing destination, always shown first. */
export const DASHBOARD_NAV: NavItem = {
  id: "dashboard",
  href: "/",
  label: "Dashboard",
  icon: LayoutDashboard,
  description: "Study overview",
};

/**
 * The five learning modules, in the order they are planned
 * (see docs/foundation/06-development-plan.md).
 */
export const MODULE_NAV: NavItem[] = [
  {
    id: "dictionary",
    href: "/dictionary",
    label: "Dictionary",
    icon: Languages,
    description:
      "Discover German vocabulary, meanings, examples, and pronunciation.",
  },
  {
    id: "pronunciation",
    href: "/pronunciation",
    label: "Pronunciation Training",
    icon: Mic,
    description:
      "Improve German pronunciation through structured listening and speaking exercises.",
  },
  {
    id: "writing-listening",
    href: "/writing-listening",
    label: "Writing & Listening",
    icon: Headphones,
    description:
      "Practice writing, listening, dictation, and German comprehension.",
  },
  {
    id: "textbooks",
    href: "/textbooks",
    label: "Textbook Library",
    icon: Library,
    description: "Import and study German textbooks and learning materials.",
  },
  {
    id: "grammar",
    href: "/grammar",
    label: "Grammar & Sentence Structure",
    icon: BookOpen,
    description: "Understand German grammar and build natural sentences.",
  },
  {
    id: "patterns",
    href: "/patterns",
    label: "Sentence Patterns",
    icon: PenLine,
    description: "Practical patterns for real conversations.",
  },
];

/** Pinned to the bottom of the sidebar. */
export const SETTINGS_NAV: NavItem = {
  id: "settings",
  href: "/settings",
  label: "Settings",
  icon: Settings,
  description: "Application preferences",
  footer: true,
};

export const NAV_ITEMS: NavItem[] = [DASHBOARD_NAV, ...MODULE_NAV, SETTINGS_NAV];

/** Exact match for the root route, prefix match for every other section. */
export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.href === "/") return pathname === "/";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
