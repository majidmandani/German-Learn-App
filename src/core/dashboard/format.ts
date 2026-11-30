import type { DashboardStat } from "./types";

export interface StatDisplay {
  /** Pre-formatted primary value, e.g. "1,240", "1h 05m", "—". */
  value: string;
  /** Unit shown next to the value when the value is a plain number. */
  unit?: string;
}

const numberFormat = new Intl.NumberFormat();

/** Pure formatting for dashboard statistics — safe to unit-test. */
export function formatStatValue(stat: DashboardStat): StatDisplay {
  if (stat.value === null) return { value: "—" };

  if (stat.format === "duration") {
    const totalMinutes = Math.max(0, Math.round(stat.value));
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return hours > 0
      ? { value: `${hours}h ${String(minutes).padStart(2, "0")}m` }
      : { value: `${minutes}min` };
  }

  return { value: numberFormat.format(stat.value), unit: stat.unit };
}
