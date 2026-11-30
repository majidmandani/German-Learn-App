import { Card } from "@/ui";
import { cn } from "@/lib/cn";
import { formatStatValue } from "@/core/dashboard/format";
import type { DashboardStat } from "@/core/dashboard/types";
import type { IconComponent } from "../icons";

export interface StatCardProps {
  label: string;
  icon: IconComponent;
  stat: DashboardStat;
}

/**
 * One overview statistic. The value is always supplied by the data layer —
 * when it is `null` the card shows an explicit empty state rather than 0.
 */
export function StatCard({ label, icon: Icon, stat }: StatCardProps) {
  const { value, unit } = formatStatValue(stat);
  const isEmpty = stat.value === null;

  return (
    <Card padding="md" className="flex h-full flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <span className="text-label text-ink-soft uppercase">{label}</span>
        <span
          aria-hidden
          className={cn(
            "grid size-8 shrink-0 place-items-center rounded-md bg-surface",
            isEmpty ? "text-ink-muted" : "text-accent",
          )}
        >
          <Icon className="size-4" strokeWidth={1.9} />
        </span>
      </div>

      <div className="flex items-baseline gap-1.5">
        <span
          className={cn(
            "text-title tabular-nums",
            isEmpty ? "text-ink-muted" : "text-ink",
          )}
        >
          {value}
        </span>
        {unit ? <span className="text-meta text-ink-muted">{unit}</span> : null}
      </div>

      <p className="text-meta leading-5 text-ink-muted">{stat.hint}</p>
    </Card>
  );
}
