import { cn } from "@/lib/cn";

export interface SpinnerProps {
  size?: "sm" | "md" | "lg";
  /** Accessible label; pass `label={null}` inside an element that already announces status. */
  label?: string | null;
  className?: string;
}

const sizeClass = {
  sm: "size-3.5 border",
  md: "size-5 border-2",
  lg: "size-8 border-2",
};

export function Spinner({ size = "md", label = "Loading", className }: SpinnerProps) {
  return (
    <span
      role={label ? "status" : undefined}
      aria-label={label ?? undefined}
      className={cn(
        "inline-block animate-spin rounded-full border-accent border-t-transparent",
        sizeClass[size],
        className,
      )}
    />
  );
}
