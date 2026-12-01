import { useState } from "react";
import { Badge, Button, Card, Section } from "@/ui";
import type { DictionaryEntryDetail } from "@/dictionary/entryTypes";

const DECLENSION_PREVIEW = 16;
const CONJUGATION_PREVIEW = 16;

const CASE_ORDER = ["nominative", "genitive", "dative", "accusative"];

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-label text-ink-muted uppercase">{label}</dt>
      <dd lang="de" className="text-body text-ink">
        {value}
      </dd>
    </div>
  );
}

function InflectionTable({
  rows,
  caption,
}: {
  rows: Array<{ caseName: string; number: string; variant: string | null; form: string }>;
  caption: string;
}) {
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0) return null;

  const sorted = [...rows].sort((a, b) => {
    const byCase =
      (CASE_ORDER.indexOf(a.caseName) + 1 || 99) - (CASE_ORDER.indexOf(b.caseName) + 1 || 99);
    if (byCase !== 0) return byCase;
    return a.number.localeCompare(b.number) || (a.variant ?? "").localeCompare(b.variant ?? "");
  });
  const visible = showAll ? sorted : sorted.slice(0, DECLENSION_PREVIEW);
  const hasVariant = sorted.some((row) => row.variant);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-ink-muted uppercase">{caption}</p>
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full border-collapse text-left">
          <thead className="bg-surface">
            <tr>
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Case</th>
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Number</th>
              {hasVariant ? (
                <th className="px-3 py-2 text-label text-ink-muted uppercase">Gender</th>
              ) : null}
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Form</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row, index) => (
              <tr key={`${row.caseName}-${row.number}-${row.variant ?? ""}-${index}`} className="border-t border-line">
                <td className="px-3 py-1.5 text-meta capitalize text-ink-soft">{row.caseName}</td>
                <td className="px-3 py-1.5 text-meta capitalize text-ink-soft">{row.number}</td>
                {hasVariant ? (
                  <td className="px-3 py-1.5 text-meta capitalize text-ink-muted">
                    {row.variant ?? "—"}
                  </td>
                ) : null}
                <td lang="de" className="px-3 py-1.5 text-meta text-ink">
                  {row.form}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {sorted.length > DECLENSION_PREVIEW ? (
        <div>
          <Button variant="text" size="sm" onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Show fewer forms" : `Show all ${sorted.length} forms`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ConjugationTable({ group }: { group: { tense: string; rows: Array<{ person: string; number: string; form: string }> } }) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? group.rows : group.rows.slice(0, CONJUGATION_PREVIEW);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-label text-ink-muted uppercase">{group.tense}</p>
      <div className="overflow-hidden rounded-lg border border-line">
        <table className="w-full border-collapse text-left">
          <thead className="bg-surface">
            <tr>
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Person</th>
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Number</th>
              <th className="px-3 py-2 text-label text-ink-muted uppercase">Form</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={`${group.tense}-${row.person}-${row.number}`} className="border-t border-line">
                <td className="px-3 py-1.5 text-meta capitalize text-ink-soft">{row.person.replace("-person", "")}</td>
                <td className="px-3 py-1.5 text-meta capitalize text-ink-soft">{row.number}</td>
                <td lang="de" className="px-3 py-1.5 text-meta text-ink">{row.form}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {group.rows.length > CONJUGATION_PREVIEW ? (
        <div>
          <Button variant="text" size="sm" onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Show fewer forms" : `Show all ${group.rows.length} forms`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Word-type specific grammar section. Renders nothing when no data exists. */
export function EntryGrammar({ entry }: { entry: DictionaryEntryDetail }) {
  const { partOfSpeech, grammar } = entry;

  const fields = (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
      {partOfSpeech === "noun" ? (
        <>
          <Field label="Article" value={entry.article} />
          <Field label="Gender" value={entry.gender === "m" ? "masculine" : entry.gender === "f" ? "feminine" : entry.gender === "n" ? "neuter" : null} />
          <Field label="Plural" value={entry.plural} />
          <Field label="Genitive" value={entry.genitive} />
        </>
      ) : null}

      {partOfSpeech === "verb" ? (
        <>
          <Field label="Infinitive" value={entry.infinitive ?? entry.headword} />
          <Field label="Auxiliary" value={entry.auxiliaryVerb} />
          <Field label="Past participle" value={entry.pastParticiple} />
          <Field label="Präteritum" value={entry.prateritum} />
          <div className="flex flex-col gap-0.5">
            <dt className="text-label text-ink-muted uppercase">Valency</dt>
            <dd className="flex flex-wrap gap-1.5">
              {entry.separable === true ? <Badge tone="info">Separable</Badge> : null}
              {entry.reflexive === true ? <Badge tone="info">Reflexive</Badge> : null}
              {entry.separable === null && entry.reflexive === null ? (
                <span className="text-meta text-ink-muted">Not stated by the source</span>
              ) : null}
            </dd>
          </div>
        </>
      ) : null}

      {partOfSpeech === "adjective" ? (
        <>
          <Field label="Positive" value={entry.headword} />
          <Field label="Comparative" value={entry.comparative} />
          <Field label="Superlative" value={entry.superlative} />
        </>
      ) : null}

      {partOfSpeech !== "noun" && partOfSpeech !== "verb" && partOfSpeech !== "adjective" ? (
        <>
          <Field label="Plural" value={entry.plural} />
          <Field label="Comparative" value={entry.comparative} />
          <Field label="Superlative" value={entry.superlative} />
        </>
      ) : null}
    </dl>
  );

  const hasFields =
    (partOfSpeech === "noun" && !!(entry.article || entry.plural || entry.genitive)) ||
    (partOfSpeech === "verb" &&
      !!(entry.infinitive || entry.auxiliaryVerb || entry.pastParticiple || entry.prateritum)) ||
    (partOfSpeech === "adjective" && !!(entry.comparative || entry.superlative)) ||
    (partOfSpeech !== "noun" && partOfSpeech !== "verb" && partOfSpeech !== "adjective");

  const hasConjugation = grammar.conjugation.length > 0;
  const hasDeclension = grammar.declension.length > 0;

  if (!hasFields && !hasConjugation && !hasDeclension) return null;

  return (
    <Section title="Grammar" description="Forms as recorded in the source dictionary.">
      <Card padding="md" className="flex flex-col gap-5">
        {hasFields ? fields : null}

        {hasConjugation ? (
          <div className="flex flex-col gap-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-heading text-ink">Conjugation</p>
              <Badge tone="neutral">{grammar.totalForms} source forms</Badge>
            </div>
            <div className="grid gap-5 lg:grid-cols-2">
              {grammar.conjugation.map((group) => (
                <ConjugationTable key={group.tense} group={group} />
              ))}
            </div>
          </div>
        ) : null}

        {hasDeclension ? (
          <div className="flex flex-col gap-4 border-t border-line pt-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-heading text-ink">Declension</p>
              <Badge tone="neutral">{grammar.totalForms} source forms</Badge>
            </div>
            <InflectionTable rows={grammar.declension} caption="Case and number" />
          </div>
        ) : null}
      </Card>
    </Section>
  );
}
