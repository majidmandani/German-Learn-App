import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  icon?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  /** Primary call to action — a Button from the design system. */
  action?: ReactNode;
  /** Secondary/supporting action. */
  secondaryAction?: ReactNode;
  compact?: boolean;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  secondaryAction,
  compact = false,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-lg border border-dashed border-line bg-surface/40 text-center",
        compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-10",
        className,
      )}
    >
      {icon ? (
        <span
          className="grid size-9 place-items-center rounded-md bg-panel text-ink-muted"
          aria-hidden
        >
          {icon}
        </span>
      ) : null}
      <p className="text-heading text-ink">{title}</p>
      {description ? (
        <p className="max-w-md text-meta leading-5 text-ink-muted">{description}</p>
      ) : null}
      {action || secondaryAction ? (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-2">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
