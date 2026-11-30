import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export interface ExampleSentenceProps {
  /** The sentence in its source language (typically German). */
  source: string;
  /** Optional translation / gloss shown underneath. */
  translation?: string;
  /** Substring to emphasise (usually the headword). */
  highlight?: string;
  sourceLang?: "de" | "en";
  translationLang?: "de" | "en";
  /** Small play control rendered at the end of the sentence (e.g. AudioButton). */
  action?: ReactNode;
  className?: string;
}

function withHighlight(text: string, needle?: string): ReactNode {
  if (!needle) return text;
  const index = text.toLowerCase().indexOf(needle.toLowerCase());
  if (index < 0) return text;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded-sm bg-accent/16 px-0.5 text-accent">
        {text.slice(index, index + needle.length)}
      </mark>
      {text.slice(index + needle.length)}
    </>
  );
}

/** Example sentence pair: source sentence, optional gloss, optional action slot. */
export function ExampleSentence({
  source,
  translation,
  highlight,
  sourceLang = "de",
  translationLang = "en",
  action,
  className,
}: ExampleSentenceProps) {
  return (
    <figure
      className={cn(
        "flex items-start justify-between gap-3 border-l-2 border-accent/45 py-0.5 pl-3.5",
        className,
      )}
    >
      <figcaption className="min-w-0 flex-1">
        <p lang={sourceLang} className="text-body leading-6 text-ink">
          {withHighlight(source, highlight)}
        </p>
        {translation ? (
          <p lang={translationLang} className="mt-1 text-meta leading-5 text-ink-muted">
            {translation}
          </p>
        ) : null}
      </figcaption>
      {action ? <div className="shrink-0 pt-0.5">{action}</div> : null}
    </figure>
  );
}
