import { CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/ui/primitives/Badge";

export interface AnswerIndicatorProps {
  state: "correct" | "incorrect" | "unanswered";
  /** Override the default wording ("Correct" / "Incorrect" / "Not answered"). */
  label?: string;
  /** Show the icon without the text badge (compact lists). */
  compact?: boolean;
  className?: string;
}

const config = {
  correct: { icon: CheckCircle2, text: "Correct", tone: "success" as const },
  incorrect: { icon: XCircle, text: "Incorrect", tone: "error" as const },
  unanswered: { icon: MinusCircle, text: "Not answered", tone: "neutral" as const },
};

/** Correct / incorrect answer indicator. Purely presentational. */
export function AnswerIndicator({
  state,
  label,
  compact = false,
  className,
}: AnswerIndicatorProps) {
  const c = config[state];
  const Icon = c.icon;

  if (compact) {
    return (
      <span
        role="img"
        aria-label={label ?? c.text}
        className={cn(
          "grid size-5 place-items-center",
          state === "correct" && "text-success",
          state === "incorrect" && "text-error",
          state === "unanswered" && "text-ink-muted",
          className,
        )}
      >
        <Icon className="size-5" strokeWidth={2} aria-hidden />
      </span>
    );
  }

  return (
    <Badge tone={c.tone} size="md" className={className}>
      <Icon className="size-3.5" strokeWidth={2.2} aria-hidden />
      {label ?? c.text}
    </Badge>
  );
}
