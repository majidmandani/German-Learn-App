"use client";

import { useId } from "react";
import type { SelectHTMLAttributes } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/cn";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  options: SelectOption[];
  /** Control height. Named `fieldSize` because the native `size` attribute is a number. */
  fieldSize?: "sm" | "md" | "lg";
  placeholder?: string;
}

const sizeClass = {
  sm: "h-[var(--control-h-sm)] pl-2.5 pr-8 text-[0.8125rem]",
  md: "h-[var(--control-h-md)] pl-3 pr-9",
  lg: "h-[var(--control-h-lg)] pl-3.5 pr-10 text-base",
};

export function Select({
  label,
  hint,
  error,
  options,
  fieldSize = "md",
  placeholder,
  className,
  id,
  ...rest
}: SelectProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label ? (
        <label htmlFor={fieldId} className="text-label font-medium text-ink-soft uppercase">
          {label}
        </label>
      ) : null}

      <div className="relative">
        <select
          id={fieldId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            "ds-select ds-focus w-full rounded-md border border-line-strong bg-surface text-ink",
            "transition-colors duration-[var(--duration-fast)]",
            "hover:border-surface-hover focus:bg-panel focus:outline-none",
            "disabled:cursor-not-allowed disabled:opacity-60",
            error
              ? "border-error/70 focus:border-error hover:border-error/70"
              : "border-line-strong focus:border-accent",
            sizeClass[fieldSize],
          )}
          {...rest}
        >
          {placeholder ? (
            <option value="" disabled>
              {placeholder}
            </option>
          ) : null}
          {options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))}
        </select>

        <ChevronDown
          aria-hidden
          className="pointer-events-none absolute right-2.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
          strokeWidth={2}
        />
      </div>

      {error ? (
        <p id={`${fieldId}-error`} className="text-meta text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fieldId}-hint`} className="text-meta text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
