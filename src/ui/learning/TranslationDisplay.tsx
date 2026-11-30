import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/cn";

export interface TranslationDisplayProps {
  text: string;
  /** Which language the text is written in. */
  lang?: "de" | "en";
  /** Show the direction arrow (default true). */
  showArrow?: boolean;
  tone?: "primary" | "secondary";
  className?: string;
}

/** A translated equivalent, presented as the secondary line of a word or phrase. */
export function TranslationDisplay({
  text,
  lang = "en",
  showArrow = true,
  tone = "secondary",
  className,
}: TranslationDisplayProps) {
  return (
    <p
      lang={lang}
      className={cn(
        "flex items-start gap-1.5 text-body break-words",
        tone === "secondary" ? "text-ink-soft" : "text-ink",
        className,
      )}
    >
      {showArrow ? (
        <ArrowRight
          className="mt-1 size-3.5 shrink-0 text-ink-muted"
          strokeWidth={2}
          aria-hidden
        />
      ) : null}
      <span>{text}</span>
    </p>
  );
}
