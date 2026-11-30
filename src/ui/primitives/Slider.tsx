"use client";

import { useId } from "react";
import { cn } from "@/lib/cn";

export interface SliderProps {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onChange: (value: number) => void;
  label?: string;
  /** Human-readable current value, e.g. "0.75x" or "75%". */
  valueText?: string;
  showValue?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
}

/** Presentation-only range control. The caller owns the value. */
export function Slider({
  value,
  min = 0,
  max = 100,
  step = 1,
  onChange,
  label,
  valueText,
  showValue = true,
  disabled,
  className,
  id,
}: SliderProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const span = max - min || 1;
  const progress = `${Math.min(100, Math.max(0, ((value - min) / span) * 100))}%`;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label || showValue ? (
        <div className="flex items-baseline justify-between gap-3">
          {label ? (
            <label
              htmlFor={fieldId}
              className="text-label font-medium text-ink-soft uppercase"
            >
              {label}
            </label>
          ) : (
            <span />
          )}
          {showValue ? (
            <span className="text-meta tabular-nums text-ink-muted">
              {valueText ?? String(value)}
            </span>
          ) : null}
        </div>
      ) : null}

      <input
        id={fieldId}
        type="range"
        className="ds-range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        aria-valuetext={valueText}
        style={{ ["--range-progress" as string]: progress }}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </div>
  );
}
