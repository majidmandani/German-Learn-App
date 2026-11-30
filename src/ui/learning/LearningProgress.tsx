import { cn } from "@/lib/cn";
import { ProgressBar } from "@/ui/primitives/ProgressBar";
import { ProgressRing } from "@/ui/primitives/ProgressRing";

export interface LearningProgressProps {
  value: number;
  total?: number;
  /** e.g. "Lesson progress" or "Review queue". */
  label?: string;
  /** Renders "12 / 20" next to the label. */
  showCount?: boolean;
  display?: "bar" | "ring";
  tone?: "accent" | "success" | "warning" | "error";
  size?: number;
  className?: string;
}

/**
 * Learning progress indicator. The numeric maths (what counts as progress)
 * belongs to the caller / `core` — this only presents a value.
 */
export function LearningProgress({
  value,
  total,
  label,
  showCount = false,
  display = "bar",
  tone = "accent",
  size = 56,
  className,
}: LearningProgressProps) {
  const max = total ?? 100;
  const pct = max > 0 ? Math.round((Math.min(value, max) / max) * 100) : 0;

  if (display === "ring") {
    return (
      <div className={cn("flex items-center gap-3", className)}>
        <ProgressRing
          value={value}
          max={max}
          size={size}
          tone={tone}
          label={label}
          centerLabel={`${pct}%`}
        />
        <div className="min-w-0">
          {label ? <p className="text-meta text-ink-soft">{label}</p> : null}
          {showCount ? (
            <p className="text-meta tabular-nums text-ink-muted">
              {value} / {max}
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label || showCount ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? <span className="text-meta text-ink-soft">{label}</span> : <span />}
          {showCount ? (
            <span className="text-meta tabular-nums text-ink-muted">
              {value} / {max}
            </span>
          ) : null}
        </div>
      ) : null}
      <ProgressBar value={value} max={max} tone={tone} />
    </div>
  );
}
