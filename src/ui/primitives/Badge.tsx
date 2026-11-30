"use client";

import { cn } from "@/lib/cn";

export interface BadgeProps {
  children: React.ReactNode;
  tone?: "neutral" | "accent" | "info" | "success" | "warning" | "error";
  size?: "sm" | "md";
  className?: string;
}

const toneClass = {
  neutral: "border-line bg-surface text-ink-soft",
  accent: "border-accent/35 bg-accent/12 text-accent",
  info: "border-info/35 bg-info/12 text-info",
  success: "border-success/35 bg-success/12 text-success",
  warning: "border-warning/35 bg-warning/12 text-warning",
  error: "border-error/35 bg-error/12 text-error",
};

export function Badge({ children, tone = "neutral", size = "sm", className }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-sm border font-medium whitespace-nowrap",
        size === "sm" ? "px-1.5 py-0.5 text-[0.6875rem]" : "px-2 py-1 text-[0.75rem]",
        toneClass[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
