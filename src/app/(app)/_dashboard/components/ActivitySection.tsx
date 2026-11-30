import { Activity as ActivityIcon } from "lucide-react";
import { EmptyState, Section } from "@/ui";
import type { ActivityEvent } from "@/core/dashboard/types";
import { KIND_ICONS } from "../icons";

export interface ActivitySectionProps {
  items: ActivityEvent[];
}

const timestampFormat = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/**
 * "Recent activity": recorded learning events, newest first. Empty when the
 * persistence layer has nothing to report — no sample records are ever shown.
 */
export function ActivitySection({ items }: ActivitySectionProps) {
  return (
    <Section title="Recent activity" description="The latest things you have studied.">
      {items.length === 0 ? (
        <EmptyState
          compact
          icon={<ActivityIcon className="size-5" strokeWidth={1.8} />}
          title="No activity recorded yet"
          description="Words learned, exercises completed, grammar lessons and textbook sessions will be listed here as you study."
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {items.map((item) => {
            const Icon = KIND_ICONS[item.kind];
            const date = new Date(item.occurredAt);
            return (
              <li
                key={item.id}
                className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-3"
              >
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
                  {item.detail ? (
                    <span className="block truncate text-meta text-ink-muted">
                      {item.detail}
                    </span>
                  ) : null}
                </span>
                <time
                  dateTime={item.occurredAt}
                  className="shrink-0 text-meta text-ink-muted"
                >
                  {timestampFormat.format(date)}
                </time>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
