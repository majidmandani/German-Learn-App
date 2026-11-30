"use client";

import { useId } from "react";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: ReactNode;
  hint?: string;
  disabled?: boolean;
  /** Place the label before the control (default: after). */
  labelFirst?: boolean;
  className?: string;
  id?: string;
  "aria-label"?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  hint,
  disabled,
  labelFirst = false,
  className,
  id,
  ...aria
}: SwitchProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = hint ? `${fieldId}-hint` : undefined;

  const control = (
    <button
      id={fieldId}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={describedBy}
      aria-label={aria["aria-label"]}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        "relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors duration-[var(--duration-fast)]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        "disabled:cursor-not-allowed disabled:opacity-50",
        checked ? "border-accent bg-accent" : "border-line-strong bg-surface",
        !checked && "hover:bg-surface-hover",
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          "ml-0.5 inline-block size-3.5 rounded-full transition-transform duration-[var(--duration-base)] ease-[var(--ease-standard)]",
          checked ? "translate-x-4 bg-canvas" : "translate-x-0 bg-ink-muted",
        )}
      />
    </button>
  );

  if (!label && !hint) return control;

  return (
    <div
      className={cn(
        "flex items-center gap-3",
        labelFirst && "flex-row-reverse justify-between",
      )}
    >
      {control}
      <div className="flex flex-col">
        {label ? (
          <label htmlFor={fieldId} className="cursor-pointer text-body text-ink">
            {label}
          </label>
        ) : null}
        {hint ? (
          <p id={`${fieldId}-hint`} className="text-meta text-ink-muted">
            {hint}
          </p>
        ) : null}
      </div>
    </div>
  );
}
