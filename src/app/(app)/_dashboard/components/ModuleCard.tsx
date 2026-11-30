import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";
import type { IconComponent } from "../icons";

export interface ModuleCardProps {
  href: string;
  label: string;
  description: string;
  icon: IconComponent;
}

/**
 * Destination card for one learning module. Uses the shared navigation routes
 * and carries no progress indicator, because no progress is tracked yet.
 */
export function ModuleCard({ href, label, description, icon: Icon }: ModuleCardProps) {
  return (
    <Link
      href={href}
      className={cn(
        "group flex h-full flex-col gap-3 rounded-lg border border-line bg-panel p-5",
        "shadow-[var(--shadow-card)] transition-colors duration-[var(--duration-fast)]",
        "hover:border-accent/45 hover:bg-surface-hover/35",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
      )}
    >
      <span
        aria-hidden
        className="grid size-9 place-items-center rounded-md bg-surface text-accent transition-colors duration-[var(--duration-fast)] group-hover:text-accent-strong"
      >
        <Icon className="size-5" strokeWidth={1.8} />
      </span>

      <h3 className="text-heading text-ink">{label}</h3>
      <p className="flex-1 text-meta leading-5 text-ink-muted">{description}</p>

      <span className="flex items-center gap-1.5 text-meta font-medium text-accent">
        Open
        <ArrowRight
          aria-hidden
          className="size-3.5 transition-transform duration-[var(--duration-fast)] group-hover:translate-x-0.5"
          strokeWidth={2}
        />
      </span>
    </Link>
  );
}
