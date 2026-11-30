"use client";

import { Loader2, Pause, Play } from "lucide-react";
import { cn } from "@/lib/cn";
import { Tooltip } from "@/ui/primitives/Tooltip";

export interface AudioButtonProps {
  /** Playback lifecycle owned by the caller — this component only renders it. */
  state?: "idle" | "loading" | "playing";
  onClick?: () => void;
  disabled?: boolean;
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}

const sizeClass = {
  sm: "size-[var(--control-h-sm)] rounded-md",
  md: "size-[var(--control-h-md)] rounded-md",
  lg: "size-[var(--control-h-lg)] rounded-lg",
};

const iconClass = {
  sm: "size-4",
  md: "size-[18px]",
  lg: "size-5",
};

export function AudioButton({
  state = "idle",
  onClick,
  disabled,
  size = "md",
  label,
  className,
}: AudioButtonProps) {
  const text =
    label ?? (state === "playing" ? "Pause audio" : "Play audio");

  return (
    <Tooltip content={text}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || state === "loading"}
        aria-label={text}
        className={cn(
          "inline-grid place-items-center border border-line bg-panel text-accent",
          "transition-colors duration-[var(--duration-fast)]",
          "hover:border-accent/50 hover:bg-surface-hover hover:text-accent-strong",
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
          "disabled:cursor-not-allowed disabled:opacity-50",
          sizeClass[size],
          className,
        )}
      >
        <span className="grid place-items-center" aria-hidden>
          {state === "loading" ? (
            <Loader2 className={cn(iconClass[size], "animate-spin")} strokeWidth={2} />
          ) : state === "playing" ? (
            <Pause className={cn(iconClass[size], "fill-current")} strokeWidth={2} />
          ) : (
            <Play className={cn(iconClass[size], "ml-0.5 fill-current")} strokeWidth={2} />
          )}
        </span>
      </button>
    </Tooltip>
  );
}
