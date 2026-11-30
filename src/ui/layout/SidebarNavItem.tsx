"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SidebarNavItemProps {
  label: string;
  icon?: ReactNode;
  /** Renders as a link. Omit to render a button (programmatic navigation). */
  href?: string;
  active?: boolean;
  badge?: ReactNode;
  disabled?: boolean;
  /**
   * Hides the label and badge at desktop widths so the item becomes an icon in
   * the collapsed rail. Labels stay visible in the small-screen drawer.
   */
  collapsed?: boolean;
  onClick?: () => void;
  className?: string;
}

/**
 * Sidebar navigation item. The active state uses a background change plus an
 * accent rail so it is distinguishable without relying on colour alone.
 */
export function SidebarNavItem({
  label,
  icon,
  href,
  active = false,
  badge,
  disabled = false,
  collapsed = false,
  onClick,
  className,
}: SidebarNavItemProps) {
  const classes = cn(
    "group relative flex w-full items-center gap-2.5 rounded-md px-2.5 py-2",
    "text-body transition-colors duration-[var(--duration-fast)]",
    "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
    // Icon rail: centre the icon and drop the horizontal inset.
    collapsed && "md:justify-center md:px-0",
    active
      ? "bg-surface-hover font-medium text-ink"
      : "text-ink-soft hover:bg-surface-hover/55 hover:text-ink",
    disabled && "pointer-events-none opacity-45",
    className,
  );

  const inner = (
    <>
      {active ? (
        <span
          aria-hidden
          className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-r-full bg-accent"
        />
      ) : null}
      {icon ? (
        <span className="grid size-[18px] shrink-0 place-items-center" aria-hidden>
          {icon}
        </span>
      ) : null}
      <span className={cn("min-w-0 flex-1 truncate", collapsed && "md:hidden")}>
        {label}
      </span>
      {badge ? (
        <span className={cn("shrink-0", collapsed && "md:hidden")}>{badge}</span>
      ) : null}
    </>
  );

  if (href) {
    return (
      <Link
        href={href}
        aria-current={active ? "page" : undefined}
        className={classes}
        onClick={disabled ? (e) => e.preventDefault() : onClick}
      >
        {inner}
      </Link>
    );
  }

  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onClick={onClick}
      className={classes}
    >
      {inner}
    </button>
  );
}
