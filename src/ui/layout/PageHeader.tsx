import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { Breadcrumbs } from "./Breadcrumbs";

export interface PageHeaderProps {
  title: ReactNode;
  description?: ReactNode;
  /** Small metadata line (level, module, count…). */
  meta?: ReactNode;
  actions?: ReactNode;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  /** Rendered under the header, e.g. a Tabs row. */
  children?: ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  meta,
  actions,
  breadcrumbs,
  children,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {breadcrumbs && breadcrumbs.length > 0 ? (
        <Breadcrumbs items={breadcrumbs} />
      ) : null}

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-display text-ink">{title}</h1>
          {description ? (
            <p className="mt-2 max-w-2xl text-body text-ink-soft">{description}</p>
          ) : null}
          {meta ? <div className="mt-2.5 flex flex-wrap items-center gap-2">{meta}</div> : null}
        </div>

        {actions ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </div>

      {children}
    </div>
  );
}
