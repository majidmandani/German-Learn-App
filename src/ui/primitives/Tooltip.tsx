"use client";

import { useId } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type TooltipSide = "top" | "right" | "bottom" | "left";

export interface TooltipProps {
  content: ReactNode;
  side?: TooltipSide;
  disabled?: boolean;
  children: ReactNode;
}

const sideClass: Record<TooltipSide, string> = {
  top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
  bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
  left: "right-full top-1/2 -translate-y-1/2 mr-2",
  right: "left-full top-1/2 -translate-y-1/2 ml-2",
};

/**
 * Lightweight CSS tooltip for icon-only controls. The trigger is wrapped in a
 * `group`, so the tooltip also appears on keyboard focus.
 */
export function Tooltip({ content, side = "top", disabled, children }: TooltipProps) {
  const id = useId();

  return (
    <span className="group/tt relative inline-flex">
      {children}
      {disabled ? null : (
        <span
          role="tooltip"
          id={id}
          className={cn(
            "pointer-events-none absolute z-50 whitespace-nowrap rounded-md border border-line",
            "bg-surface px-2 py-1 text-meta text-ink-soft shadow-[var(--shadow-pop)]",
            "invisible opacity-0 transition-opacity delay-100 duration-[var(--duration-fast)]",
            "group-hover/tt:visible group-hover/tt:opacity-100",
            "group-focus-within/tt:visible group-focus-within/tt:opacity-100",
            sideClass[side],
          )}
        >
          {content}
        </span>
      )}
    </span>
  );
}
