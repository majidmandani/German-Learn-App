import Link from "next/link";
import { ArrowRight, History } from "lucide-react";
import { EmptyState, Section } from "@/ui";
import type { ContinueItem } from "@/core/dashboard/types";
import { KIND_ICONS } from "../icons";

export interface ContinueSectionProps {
  items: ContinueItem[];
}

/**
 * "Continue learning": the most recent resumable activity. Renders a list
 * when the data layer supplies items and an empty state otherwise — it never
 * fabricates study history.
 */
export function ContinueSection({ items }: ContinueSectionProps) {
  return (
    <Section title="Continue learning" description="Pick up where you left off.">
      {items.length === 0 ? (
        <EmptyState
          compact
          icon={<History className="size-5" strokeWidth={1.8} />}
          title="Nothing to resume yet"
          description="Once you start a review session, exercise, lesson or textbook, it will appear here so you can pick it up where you left off."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const Icon = KIND_ICONS[item.kind];
            const body = (
              <>
                <span
                  aria-hidden
                  className="grid size-8 shrink-0 place-items-center rounded-md bg-surface text-accent"
                >
                  <Icon className="size-4" strokeWidth={1.9} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-body text-ink">
                    {item.title}
                  </span>
                  {item.subtitle ? (
                    <span className="block truncate text-meta text-ink-muted">
                      {item.subtitle}
                    </span>
                  ) : null}
                </span>
              </>
            );

            return (
              <li key={item.id}>
                {item.href ? (
                  <Link
                    href={item.href}
                    className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3 transition-colors duration-[var(--duration-fast)] hover:bg-surface-hover/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    {body}
                    <span className="flex shrink-0 items-center gap-1.5 text-meta font-medium text-accent">
                      Resume
                      <ArrowRight aria-hidden className="size-3.5" strokeWidth={2} />
                    </span>
                  </Link>
                ) : (
                  <div className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
