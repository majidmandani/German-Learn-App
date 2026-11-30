import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface NavGroupProps {
  /** Small uppercase group label. Omit for an unlabelled cluster. */
  label?: string;
  /** Hides the label at desktop widths when the sidebar is an icon rail. */
  collapsed?: boolean;
  children: ReactNode;
  className?: string;
}

export function NavGroup({ label, collapsed = false, children, className }: NavGroupProps) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      {label ? (
        <p
          className={cn(
            "px-2.5 pt-4 pb-1 text-label text-ink-muted uppercase",
            collapsed && "md:hidden",
          )}
        >
          {label}
        </p>
      ) : (
        <div className="h-2" />
      )}
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  );
}
