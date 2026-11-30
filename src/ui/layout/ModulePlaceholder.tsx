import { Layers } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/ui/primitives/Badge";
import { EmptyState } from "@/ui/primitives/EmptyState";

export interface ModulePlaceholderProps {
  /** Human-readable module name, e.g. "Dictionary". */
  module: string;
  /** What the module will contain once implemented. */
  description: string;
  /** Task or milestone expected to deliver it. */
  plannedFor?: string;
  className?: string;
}

/**
 * Honest development placeholder: states that a destination exists as a route
 * and page shell only. It deliberately offers no controls, because the module
 * itself is not implemented yet.
 */
export function ModulePlaceholder({
  module,
  description,
  plannedFor,
  className,
}: ModulePlaceholderProps) {
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      <div className="flex flex-wrap items-center gap-2.5">
        <Badge tone="neutral">Not implemented</Badge>
        <span className="text-meta text-ink-muted">
          {plannedFor ? `Planned for ${plannedFor}` : "Planned for a later task"}
        </span>
      </div>

      <EmptyState
        icon={<Layers className="size-5" strokeWidth={1.8} />}
        title={`${module} will be built in a later task`}
        description={description}
      />
    </div>
  );
}
