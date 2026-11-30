import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface PageContainerProps {
  children: ReactNode;
  /** Narrower measure for reading-heavy views. */
  width?: "default" | "narrow" | "wide";
  className?: string;
}

const widthClass = {
  default: "max-w-[var(--content-max)]",
  narrow: "max-w-3xl",
  wide: "max-w-[1440px]",
};

export function PageContainer({
  children,
  width = "default",
  className,
}: PageContainerProps) {
  return (
    <div
      className={cn(
        "mx-auto w-full px-[var(--space-page-x)] py-[var(--space-page-y)]",
        widthClass[width],
        className,
      )}
    >
      {children}
    </div>
  );
}
