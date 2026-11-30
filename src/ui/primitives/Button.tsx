"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "text" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  iconLeft?: ReactNode;
  iconRight?: ReactNode;
}

const variantClass: Record<ButtonVariant, string> = {
  primary:
    "bg-accent text-canvas hover:bg-accent-strong active:bg-accent-strong disabled:bg-accent disabled:text-canvas",
  secondary:
    "bg-panel border border-line text-ink hover:bg-surface-hover active:bg-surface-hover disabled:bg-panel",
  text: "text-ink-soft hover:text-ink hover:bg-surface-hover/70 active:bg-surface-hover disabled:text-ink-disabled disabled:hover:bg-transparent",
  danger:
    "bg-error/14 border border-error/35 text-error hover:bg-error/24 active:bg-error/24 disabled:bg-error/14",
};

/* Each size carries its own font-size so no two text-size utilities can collide. */
const sizeClass: Record<ButtonSize, string> = {
  sm: "h-[var(--control-h-sm)] px-[var(--control-px-sm)] text-[0.8125rem] gap-1.5",
  md: "h-[var(--control-h-md)] px-[var(--control-px-md)] text-button gap-2",
  lg: "h-[var(--control-h-lg)] px-[var(--control-px-lg)] text-base gap-2",
};

const iconSize: Record<ButtonSize, string> = {
  sm: "size-3.5",
  md: "size-4",
  lg: "size-[18px]",
};

export function Button({
  variant = "primary",
  size = "md",
  loading = false,
  fullWidth = false,
  iconLeft,
  iconRight,
  className,
  children,
  disabled,
  type = "button",
  ...rest
}: ButtonProps) {
  const iconCls = iconSize[size];
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        "ds-focus relative inline-flex select-none items-center justify-center rounded-md",
        "font-medium whitespace-nowrap",
        "transition-[background-color,border-color,color,opacity] duration-[var(--duration-fast)] ease-[var(--ease-standard)]",
        "disabled:cursor-not-allowed disabled:opacity-55",
        "active:translate-y-[0.5px]",
        variantClass[variant],
        sizeClass[size],
        fullWidth && "w-full",
        className,
      )}
      {...rest}
    >
      {loading ? (
        <span
          aria-hidden
          className={cn(
            "size-4 animate-spin rounded-full border-2 border-current border-t-transparent opacity-80",
            iconCls,
          )}
        />
      ) : (
        iconLeft
      )}
      {children}
      {!loading && iconRight}
    </button>
  );
}
