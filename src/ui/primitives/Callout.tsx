import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export type CalloutTone = "success" | "warning" | "error" | "info";

export interface CalloutProps {
  tone?: CalloutTone;
  title?: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

const toneClass: Record<CalloutTone, { box: string; text: string; icon: string }> = {
  success: {
    box: "border-success/35 bg-success/10",
    text: "text-success",
    icon: "text-success",
  },
  warning: {
    box: "border-warning/35 bg-warning/10",
    text: "text-warning",
    icon: "text-warning",
  },
  error: {
    box: "border-error/35 bg-error/10",
    text: "text-error",
    icon: "text-error",
  },
  info: { box: "border-info/35 bg-info/10", text: "text-info", icon: "text-info" },
};

const defaultIcon: Record<CalloutTone, ReactNode> = {
  success: <CheckCircle2 className="size-4" strokeWidth={2} />,
  warning: <AlertTriangle className="size-4" strokeWidth={2} />,
  error: <XCircle className="size-4" strokeWidth={2} />,
  info: <Info className="size-4" strokeWidth={2} />,
};

export function Callout({
  tone = "info",
  title,
  children,
  icon,
  onDismiss,
  className,
}: CalloutProps) {
  const t = toneClass[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-3 rounded-lg border px-3.5 py-3",
        t.box,
        className,
      )}
    >
      <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center", t.icon)} aria-hidden>
        {icon ?? defaultIcon[tone]}
      </span>

      <div className="min-w-0 flex-1">
        {title ? (
          <p className={cn("text-button font-medium", t.text)}>{title}</p>
        ) : null}
        {children ? (
          <div className={cn("text-meta leading-5", title ? "mt-1 text-ink-soft" : t.text)}>
            {children}
          </div>
        ) : null}
      </div>

      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className={cn(
            "-mr-1 -mt-0.5 grid size-6 shrink-0 place-items-center rounded-sm",
            "text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink",
            "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
          )}
        >
          <X className="size-3.5" strokeWidth={2.2} aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
