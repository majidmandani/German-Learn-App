import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ScrollAreaProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /** Clips content and scrolls vertically. */
  maxHeight?: number | string;
  /** Horizontal scrolling (rare — the app must not require it). */
  horizontal?: boolean;
}

export function ScrollArea({
  children,
  maxHeight,
  horizontal = false,
  className,
  ...rest
}: ScrollAreaProps) {
  return (
    <div
      className={cn(
        "ds-scroll overflow-y-auto overscroll-contain",
        horizontal ? "overflow-x-auto" : "overflow-x-hidden",
        className,
      )}
      style={{ maxHeight }}
      {...rest}
    >
      {children}
    </div>
  );
}
