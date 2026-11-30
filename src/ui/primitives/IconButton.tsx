"use client";

import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Tooltip } from "./Tooltip";

export type IconButtonVariant = "ghost" | "outline" | "accent";
export type IconButtonSize = "sm" | "md" | "lg";

export interface IconButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  icon: ReactNode;
  /** Required: an icon-only control must always expose an accessible name. */
  label: string;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  /** Set false when the control already has a visible text label nearby. */
  tooltip?: boolean;
}

const variantClass: Record<IconButtonVariant, string> = {
  ghost: "text-ink-soft hover:text-ink hover:bg-surface-hover/70 active:bg-surface-hover",
  outline:
    "border border-line bg-panel text-ink-soft hover:bg-surface-hover hover:text-ink",
  accent: "bg-accent text-canvas hover:bg-accent-strong",
};

const sizeClass: Record<IconButtonSize, string> = {
  sm: "size-[var(--control-h-sm)] rounded-md",
  md: "size-[var(--control-h-md)] rounded-md",
  lg: "size-[var(--control-h-lg)] rounded-lg",
};

const iconClass: Record<IconButtonSize, string> = {
  sm: "size-4",
  md: "size-[18px]",
  lg: "size-5",
};

export function IconButton({
  icon,
  label,
  variant = "ghost",
  size = "md",
  tooltip = true,
  className,
  type = "button",
  ...rest
}: IconButtonProps) {
  const button = (
    <button
      type={type}
      aria-label={label}
      className={cn(
        "ds-focus inline-flex shrink-0 items-center justify-center transition-colors duration-[var(--duration-fast)]",
        "disabled:cursor-not-allowed disabled:opacity-50",
        variantClass[variant],
        sizeClass[size],
        className,
      )}
      {...rest}
    >
      <span className={cn("grid place-items-center", iconClass[size])} aria-hidden>
        {icon}
      </span>
    </button>
  );

  if (!tooltip) return button;
  return <Tooltip content={label}>{button}</Tooltip>;
}
