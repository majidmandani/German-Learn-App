import { cn } from "@/lib/cn";

export interface IpaDisplayProps {
  /** Phonetic transcription without the surrounding slashes. */
  ipa: string;
  /** Adds the /…/ delimiters (default true). */
  delimiters?: boolean;
  tone?: "muted" | "soft" | "accent";
  className?: string;
}

const toneClass = {
  muted: "text-ink-muted",
  soft: "text-ink-soft",
  accent: "text-accent",
};

/**
 * IPA phonetic text. Uses the dedicated phonetic font stack and slightly
 * looser tracking so symbols such as ə ʃ ç ɪ remain legible.
 */
export function IpaDisplay({
  ipa,
  delimiters = true,
  tone = "muted",
  className,
}: IpaDisplayProps) {
  return (
    <span
      lang="de"
      className={cn(
        "font-phonetic text-ipa tracking-[0.02em] tabular-nums",
        toneClass[tone],
        className,
      )}
    >
      {delimiters ? `/${ipa}/` : ipa}
    </span>
  );
}
