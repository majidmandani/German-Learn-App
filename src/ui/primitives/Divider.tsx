import { cn } from "@/lib/cn";

export interface DividerProps {
  orientation?: "horizontal" | "vertical";
  /** Optional centered label, e.g. "or". */
  label?: string;
  className?: string;
}

export function Divider({ orientation = "horizontal", label, className }: DividerProps) {
  if (orientation === "vertical") {
    return (
      <span
        role="separator"
        aria-orientation="vertical"
        className={cn("inline-block w-px self-stretch bg-line", className)}
      />
    );
  }

  if (label) {
    return (
      <div className={cn("flex items-center gap-3", className)} role="separator">
        <span className="h-px flex-1 bg-line" />
        <span className="text-meta text-ink-muted">{label}</span>
        <span className="h-px flex-1 bg-line" />
      </div>
    );
  }

  return <hr className={cn("h-px w-full border-0 bg-line", className)} />;
}
