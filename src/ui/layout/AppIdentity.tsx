import { cn } from "@/lib/cn";

export interface AppIdentityProps {
  /** Collapses to the bare mark at desktop widths (small-screen drawer keeps the name). */
  collapsed?: boolean;
  className?: string;
}

/**
 * Text-based application identity: a letter tile plus the wordmark.
 * Deliberately simple — the shell, not branding, is the visual focus.
 */
export function AppIdentity({ collapsed = false, className }: AppIdentityProps) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5 px-1", className)}>
      <span
        aria-hidden
        className="grid size-7 shrink-0 place-items-center rounded-md bg-accent text-[0.8125rem] leading-none font-semibold text-canvas"
      >
        D
      </span>
      <span className={cn("flex min-w-0 flex-col", collapsed && "md:hidden")}>
        <span className="truncate text-button font-semibold tracking-tight text-ink">
          Deutschwerk
        </span>
        <span className="truncate text-[0.6875rem] leading-tight text-ink-muted">
          German learning
        </span>
      </span>
    </div>
  );
}
