import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  padding?: "none" | "sm" | "md" | "lg";
  /** Subtle hover affordance for cards that act as click targets. */
  interactive?: boolean;
  tone?: "default" | "raised";
}

const paddingClass = {
  none: "",
  sm: "p-3",
  md: "p-[var(--space-card)]",
  lg: "p-6",
};

export function Card({
  padding = "md",
  interactive = false,
  tone = "default",
  className,
  ...rest
}: CardProps) {
  return (
    <div
      className={cn(
        "rounded-lg border border-line",
        tone === "default" ? "bg-panel" : "bg-surface",
        "shadow-[var(--shadow-card)]",
        paddingClass[padding],
        interactive &&
          "cursor-pointer transition-colors duration-[var(--duration-fast)] hover:border-surface-hover hover:bg-surface-hover/40",
        className,
      )}
      {...rest}
    />
  );
}
