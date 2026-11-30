import { cn } from "@/lib/cn";

export interface ProgressRingProps {
  /** 0–100 unless `max` is set. */
  value: number;
  max?: number;
  size?: number;
  thickness?: number;
  tone?: "accent" | "success" | "warning" | "error";
  /** Rendered in the middle of the ring, e.g. "72%". */
  centerLabel?: string;
  /** Announced to assistive tech; required if the ring is the only indicator. */
  label?: string;
  className?: string;
}

const toneClass = {
  accent: "stroke-accent",
  success: "stroke-success",
  warning: "stroke-warning",
  error: "stroke-error",
};

export function ProgressRing({
  value,
  max = 100,
  size = 48,
  thickness = 4,
  tone = "accent",
  centerLabel,
  label,
  className,
}: ProgressRingProps) {
  const clamped = max > 0 ? Math.min(max, Math.max(0, value)) : 0;
  const pct = max > 0 ? clamped / max : 0;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  return (
    <div
      className={cn("relative inline-grid place-items-center", className)}
      style={{ width: size, height: size }}
      role={label ? "progressbar" : undefined}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-label={label}
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          className="stroke-line"
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={thickness}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={circumference * (1 - pct)}
          className={cn(
            toneClass[tone],
            "transition-[stroke-dashoffset] duration-[var(--duration-base)] ease-[var(--ease-standard)]",
          )}
        />
      </svg>
      {centerLabel ? (
        <span className="absolute text-[0.6875rem] font-medium tabular-nums text-ink-soft">
          {centerLabel}
        </span>
      ) : null}
    </div>
  );
}
