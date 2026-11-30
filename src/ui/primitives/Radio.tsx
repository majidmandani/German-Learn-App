"use client";

import { useId } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface RadioProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type"> {
  label?: ReactNode;
  hint?: string;
}

const dotClass =
  "peer absolute inset-0 grid size-4 place-items-center rounded-full border border-line-strong bg-surface " +
  "transition-colors duration-[var(--duration-fast)] " +
  "group-hover/rad:border-surface-hover " +
  "peer-checked:border-accent " +
  "peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent " +
  "peer-disabled:cursor-not-allowed peer-disabled:opacity-50";

export function Radio({ label, hint, className, id, ...rest }: RadioProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = hint ? `${fieldId}-hint` : undefined;

  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label
        htmlFor={fieldId}
        className="group/rad inline-flex cursor-pointer items-start gap-2.5 select-none"
      >
        <span className="relative mt-0.5 inline-flex size-4 shrink-0">
          <input
            id={fieldId}
            type="radio"
            aria-describedby={describedBy}
            className="peer size-4 cursor-pointer appearance-none"
            {...rest}
          />
          <span className={dotClass} aria-hidden />
          <span className="pointer-events-none absolute inset-0 m-auto size-1.5 scale-0 rounded-full bg-accent transition-transform peer-checked:scale-100" aria-hidden />
        </span>

        {label ? <span className="text-body leading-5 text-ink">{label}</span> : null}
      </label>

      {hint ? (
        <p id={`${fieldId}-hint`} className="pl-6 text-meta text-ink-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
