import { cn } from "@/lib/cn";

export interface ProgressBarProps {
  /** 0–100 unless `max` is set. Omit together with `indeterminate`. */
  value?: number;
  max?: number;
  label?: string;
  showValue?: boolean;
  tone?: "accent" | "success" | "warning" | "error";
  size?: "sm" | "md";
  indeterminate?: boolean;
  className?: string;
}

const toneClass = {
  accent: "bg-accent",
  success: "bg-success",
  warning: "bg-warning",
  error: "bg-error",
};

export function ProgressBar({
  value,
  max = 100,
  label,
  showValue = false,
  tone = "accent",
  size = "md",
  indeterminate = false,
  className,
}: ProgressBarProps) {
  const raw = value ?? 0;
  const clamped = max > 0 ? Math.min(max, Math.max(0, raw)) : 0;
  const pct = max > 0 ? (clamped / max) * 100 : 0;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? (
            <span className="text-meta text-ink-soft">{label}</span>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className="text-meta tabular-nums text-ink-muted">
              {Math.round(pct)}%
            </span>
          ) : null}
        </div>
      ) : null}

      <div
        role="progressbar"
        aria-valuenow={indeterminate ? undefined : Math.round(clamped)}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-label={label}
        className={cn(
          "w-full overflow-hidden rounded-full bg-line-strong",
          size === "sm" ? "h-1" : "h-1.5",
        )}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-[var(--duration-base)] ease-[var(--ease-standard)]",
            toneClass[tone],
            indeterminate && "w-1/3 animate-pulse",
          )}
          style={indeterminate ? undefined : { width: `${pct}%` }}
        />
      </div>
    </div>
  );
}
