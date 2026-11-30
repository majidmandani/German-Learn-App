"use client";

import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

export interface CheckboxProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  hint?: string;
  error?: string;
}

const boxClass =
  "peer absolute inset-0 grid size-4 place-items-center rounded-[4px] border border-line-strong bg-surface " +
  "transition-colors duration-[var(--duration-fast)] " +
  "group-hover/chk:border-surface-hover " +
  "peer-checked:border-accent peer-checked:bg-accent " +
  "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent " +
  "peer-disabled:cursor-not-allowed peer-disabled:opacity-50";

export function Checkbox({
  label,
  hint,
  error,
  className,
  id,
  ...rest
}: CheckboxProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label
        htmlFor={fieldId}
        className="group/chk inline-flex cursor-pointer items-start gap-2.5 select-none"
      >
        <span className="relative mt-0.5 inline-flex size-4 shrink-0">
          <input
            id={fieldId}
            type="checkbox"
            aria-describedby={describedBy}
            aria-invalid={error ? true : undefined}
            className="peer size-4 cursor-pointer appearance-none"
            {...rest}
          />
          <span className={cn(boxClass, error && "peer-checked:border-error peer-checked:bg-error")} aria-hidden />
          <Check
            className="pointer-events-none absolute inset-0 m-auto size-3 text-canvas opacity-0 transition-opacity peer-checked:opacity-100"
            strokeWidth={3}
            aria-hidden
          />
        </span>

        {label ? (
          <span className="text-body leading-5 text-ink">{label}</span>
        ) : null}
      </label>

      {error ? (
        <p id={`${fieldId}-error`} className="pl-6 text-meta text-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${fieldId}-hint`} className="pl-6 text-meta text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
