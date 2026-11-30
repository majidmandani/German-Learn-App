"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/ui/primitives/Badge";

const dateFormat = new Intl.DateTimeFormat(undefined, {
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

function greetingFor(date: Date): string {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export interface WelcomeHeaderProps {
  /** Raw CEFR level from the data layer, or null when none is set. */
  level: string | null;
  /** Short description of the learner's current activity, supplied as data. */
  summary: string;
}

/**
 * Welcome header: time-of-day greeting, activity description, proficiency
 * level and the current local date. The date comes from the system clock and
 * refreshes while the app is open — nothing here is hardcoded.
 */
export function WelcomeHeader({ level, summary }: WelcomeHeaderProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
      <div className="min-w-0 flex-1">
        <p className="text-label text-ink-muted uppercase">Dashboard</p>
        <h1
          className="mt-2 text-display text-ink"
          suppressHydrationWarning
        >
          {greetingFor(now)}
        </h1>
        <p className="mt-2 max-w-2xl text-body text-ink-soft">{summary}</p>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-2 pt-1">
        {/* No `dateTime` attribute: the page is statically rendered, so the
            server-rendered timestamp would differ from the client's on
            hydration and trigger an attribute mismatch warning. */}
        <time suppressHydrationWarning className="text-meta text-ink-muted">
          {dateFormat.format(now)}
        </time>
        <Badge tone={level ? "accent" : "neutral"} size="md">
          {level ? `Level ${level}` : "Level not set"}
        </Badge>
      </div>
    </header>
  );
}
