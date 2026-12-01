"use client";

import { useId } from "react";
import type { InputHTMLAttributes, ReactNode, Ref } from "react";
import { cn } from "@/lib/cn";

export type FieldSize = "sm" | "md" | "lg";

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  label?: string;
  hint?: string;
  error?: string;
  iconLeft?: ReactNode;
  trailing?: ReactNode;
  /** Control height. Named `fieldSize` because the native `size` attribute is a number. */
  fieldSize?: FieldSize;
  /** React 19 passes `ref` as a plain prop. */
  ref?: Ref<HTMLInputElement>;
}

const sizeClass: Record<FieldSize, string> = {
  sm: "h-[var(--control-h-sm)] px-2.5 text-[0.8125rem]",
  md: "h-[var(--control-h-md)] px-3",
  lg: "h-[var(--control-h-lg)] px-3.5 text-base",
};

const controlClass =
  "w-full rounded-md border border-line-strong bg-surface text-ink placeholder:text-ink-muted " +
  "transition-[border-color,background-color,box-shadow] duration-[var(--duration-fast)] " +
  "hover:border-surface-hover " +
  "focus:bg-panel focus:outline-none " +
  "disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-line-strong";

export function Input({
  label,
  hint,
  error,
  iconLeft,
  trailing,
  fieldSize = "md",
  className,
  id,
  ref,
  ...rest
}: InputProps) {
  const autoId = useId();
  const fieldId = id ?? autoId;
  const describedBy = error ? `${fieldId}-error` : hint ? `${fieldId}-hint` : undefined;

  return (
    <div className={cn("flex w-full flex-col gap-1.5", className)}>
      {label ? (
        <label
          htmlFor={fieldId}
          className="text-label font-medium text-ink-soft uppercase"
        >
          {label}
        </label>
      ) : null}

      <div className="relative flex items-center">
        {iconLeft ? (
          <span
            aria-hidden
            className="pointer-events-none absolute left-3 grid size-4 place-items-center text-ink-muted"
          >
            {iconLeft}
          </span>
        ) : null}

        <input
          id={fieldId}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            controlClass,
            sizeClass[fieldSize],
            iconLeft ? "pl-9" : undefined,
            trailing ? "pr-10" : undefined,
            error
              ? "border-error/70 focus:border-error hover:border-error/70"
              : "border-line-strong focus:border-accent",
          )}
          {...rest}
        />

        {trailing ? (
          <span className="absolute right-1.5 flex items-center">{trailing}</span>
        ) : null}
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
