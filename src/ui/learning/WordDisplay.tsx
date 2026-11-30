import { cn } from "@/lib/cn";

export interface WordDisplayProps {
  word: string;
  /** German noun article, shown before the word in the secondary accent. */
  article?: "der" | "die" | "das";
  /** Used for correct hyphenation and screen-reader pronunciation. */
  lang?: "de" | "en";
  size?: "sm" | "md" | "lg";
  /** Renders the headword in the muted/disabled tone (e.g. masked answers). */
  muted?: boolean;
  className?: string;
}

const sizeClass = {
  sm: "text-heading",
  md: "text-vocab",
  lg: "text-[1.75rem] leading-tight",
};

/** German vocabulary presentation. Visual only — no look-up or translation logic. */
export function WordDisplay({
  word,
  article,
  lang = "de",
  size = "md",
  muted = false,
  className,
}: WordDisplayProps) {
  return (
    <div className={cn("flex items-baseline gap-2", className)}>
      {article ? (
        <span
          lang="de"
          className={cn(
            "text-meta font-medium text-accent-secondary",
            muted && "text-ink-disabled",
          )}
        >
          {article}
        </span>
      ) : null}
      <span
        lang={lang}
        className={cn(
          "font-medium break-words text-ink",
          sizeClass[size],
          muted && "text-ink-muted",
        )}
      >
        {word}
      </span>
    </div>
  );
}
