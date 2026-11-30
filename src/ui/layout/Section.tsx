import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface SectionProps {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** Adds a top divider above the section header. */
  divided?: boolean;
  className?: string;
  /** Heading level for the section title (keeps document outline correct). */
  as?: "h2" | "h3";
}

export function Section({
  title,
  description,
  actions,
  children,
  divided = false,
  className,
  as: Heading = "h2",
}: SectionProps) {
  return (
    <section className={cn("flex flex-col gap-4", divided && "pt-6", className)}>
      {title || actions ? (
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            {title ? (
              <Heading className="text-title text-ink">{title}</Heading>
            ) : null}
            {description ? (
              <p className="mt-1 text-meta text-ink-muted">{description}</p>
            ) : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}

      {children}
    </section>
  );
}
