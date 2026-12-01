import { Card, Badge, IpaDisplay, ExampleSentence } from "@/ui";
import { cn } from "@/lib/cn";
import type { SearchResult } from "@/dictionary/searchTypes";

export const POS_LABELS: Record<string, string> = {
  noun: "Noun",
  verb: "Verb",
  adjective: "Adjective",
  adverb: "Adverb",
  preposition: "Preposition",
  postposition: "Postposition",
  conjunction: "Conjunction",
  pronoun: "Pronoun",
  determiner: "Determiner",
  numeral: "Numeral",
  article: "Article",
  interjection: "Interjection",
  particle: "Particle",
  prefix: "Prefix",
  suffix: "Suffix",
  phrase: "Phrase",
  proper_noun: "Proper noun",
  symbol: "Symbol",
  punctuation: "Punctuation",
  contraction: "Contraction",
  character: "Character",
  interfix: "Interfix",
};

const MATCH_LABELS: Record<string, string> = {
  headword: "Exact match",
  inflection: "Inflected form",
  translation: "English translation",
  prefix: "Starts with",
  partial: "Contains",
};

interface Chip {
  label: string;
  value: string;
}

/** One dictionary entry in the result list. Presentational only. */
export function SearchResultCard({
  result,
  searchedForm,
  onOpen,
}: {
  result: SearchResult;
  searchedForm: string;
  /** Opens the full entry detail view. */
  onOpen?: () => void;
}) {
  const chips: Chip[] = [];
  if (result.plural) chips.push({ label: "Plural", value: result.plural });
  if (result.genitive) chips.push({ label: "Genitive", value: result.genitive });
  if (result.auxiliaryVerb || result.pastParticiple) {
    chips.push({
      label: "Participle",
      value: [result.auxiliaryVerb, result.pastParticiple].filter(Boolean).join(" "),
    });
  }
  if (result.prateritum) chips.push({ label: "Präteritum", value: result.prateritum });
  if (result.infinitive) chips.push({ label: "Infinitive", value: result.infinitive });
  if (result.comparative) chips.push({ label: "Comparative", value: result.comparative });
  if (result.superlative) chips.push({ label: "Superlative", value: result.superlative });

  const isInflection = result.matchedVia === "inflection" && result.matchedForm;

  return (
    <Card
      padding="md"
      className={cn(
        "flex flex-col gap-3",
        onOpen && "transition-colors duration-[var(--duration-fast)] hover:border-accent/45",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-2">
        <div className="flex flex-wrap items-baseline gap-2.5">
          {result.article ? (
            <span lang="de" className="text-meta font-medium text-accent-secondary">
              {result.article}
            </span>
          ) : null}
          <h3 lang="de" className="text-vocab font-medium break-words text-ink">
            {onOpen ? (
              <button
                type="button"
                onClick={onOpen}
                className={cn(
                  "rounded-sm transition-colors hover:text-accent",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                )}
              >
                {result.headword}
              </button>
            ) : (
              result.headword
            )}
          </h3>
          {result.ipa ? <IpaDisplay ipa={result.ipa} tone="muted" /> : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge tone="neutral">{MATCH_LABELS[result.matchedVia] ?? "Match"}</Badge>
          {result.partOfSpeech ? (
            <Badge tone="info">{POS_LABELS[result.partOfSpeech] ?? result.partOfSpeech}</Badge>
          ) : null}
        </div>
      </div>

      {isInflection ? (
        <p className="text-meta text-ink-muted">
          Searched form{" "}
          <span lang="de" className="text-ink-soft">
            “{searchedForm}”
          </span>{" "}
          matched the inflected form{" "}
          <span lang="de" className="text-ink-soft">
            “{result.matchedForm}”
          </span>
          , base form{" "}
          <span lang="de" className="text-ink">
            {result.headword}
          </span>
          .
        </p>
      ) : null}

      {chips.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <li key={chip.label}>
              <Badge tone="neutral">
                <span className="text-ink-muted">{chip.label}</span>
                <span lang="de" className="text-ink-soft">
                  {chip.value}
                </span>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-line pt-3">
        {result.senses.length === 0 ? (
          <p className="text-meta text-ink-muted">
            Imported without an English gloss — no meaning is available for this entry.
          </p>
        ) : (
          result.senses.map((sense, index) => (
            <div key={sense.id} className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-meta tabular-nums text-ink-muted">
                  {index + 1}.
                </span>
                <p className="text-body text-ink">{sense.definition ?? "—"}</p>
                {sense.usageLabel ? (
                  <Badge tone="warning">{sense.usageLabel}</Badge>
                ) : null}
              </div>

              {sense.translations.length > 0 ? (
                <p className="pl-5 text-meta leading-5 text-ink-soft">
                  <span className="text-ink-muted">→ </span>
                  {sense.translations.join(" · ")}
                </p>
              ) : null}

              {sense.examples.map((example) => (
                <ExampleSentence
                  key={example.german}
                  className="mt-1"
                  source={example.german}
                  translation={example.english ?? undefined}
                />
              ))}
            </div>
          ))
        )}
      </div>
    </Card>
  );
}
