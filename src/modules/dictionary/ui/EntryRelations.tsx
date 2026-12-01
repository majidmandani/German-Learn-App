import { useState } from "react";
import { Badge, Button, Card, Section } from "@/ui";
import { cn } from "@/lib/cn";
import type { EntryRelation, RelationType } from "@/dictionary/entryTypes";

const GROUPS: Array<{ type: RelationType; title: string }> = [
  { type: "synonym", title: "Synonyms" },
  { type: "antonym", title: "Antonyms" },
  { type: "family", title: "Word family" },
  { type: "related", title: "Related words & compounds" },
  { type: "hyponym", title: "Hyponyms" },
  { type: "hypernym", title: "Hypernyms" },
  { type: "coordinate", title: "Coordinate terms" },
  { type: "meronym", title: "Parts" },
  { type: "holonym", title: "Wholes" },
];

const POS_LABELS: Record<string, string> = {
  noun: "noun",
  verb: "verb",
  adjective: "adjective",
  adverb: "adverb",
  proper_noun: "proper noun",
  phrase: "phrase",
};

const GROUP_PREVIEW = 24;

function RelationChip({
  relation,
  onOpen,
}: {
  relation: EntryRelation;
  onOpen: (entryId: string) => void;
}) {
  const label = POS_LABELS[relation.targetPartOfSpeech ?? ""] ?? null;

  const content = (
    <>
      {relation.targetArticle ? (
        <span lang="de" className="text-accent-secondary">
          {relation.targetArticle}
        </span>
      ) : null}
      <span lang="de">{relation.targetWord}</span>
      {label ? <span className="text-ink-muted">· {label}</span> : null}
    </>
  );

  // Only navigable when the target lemma is present in the dataset — an
  // unresolved word is shown as plain text rather than a dead link.
  if (!relation.targetEntryId) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1 text-meta text-ink-muted">
        {content}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpen(relation.targetEntryId as string)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border border-line bg-surface px-2.5 py-1",
        "text-meta text-ink-soft transition-colors hover:border-accent/45 hover:bg-surface-hover hover:text-ink",
        "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent",
      )}
    >
      {content}
    </button>
  );
}

/**
 * One relation group. Entries are capped because productive nouns in the
 * source really do carry hundreds of derived forms (e.g. "Haus": 736) — the
 * full count stays visible and openable targets are listed first.
 */
function RelationGroup({
  title,
  items,
  onOpen,
}: {
  title: string;
  items: EntryRelation[];
  onOpen: (entryId: string) => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const ordered = [...items].sort(
    (a, b) =>
      Number(b.targetEntryId !== null) - Number(a.targetEntryId !== null) ||
      a.targetWord.localeCompare(b.targetWord, "de"),
  );
  const visible = showAll ? ordered : ordered.slice(0, GROUP_PREVIEW);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <p className="text-label text-ink-muted uppercase">{title}</p>
        <Badge tone="neutral">{items.length}</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {visible.map((relation) => (
          <RelationChip
            key={`${relation.type}-${relation.targetWord}`}
            relation={relation}
            onOpen={onOpen}
          />
        ))}
      </div>
      {ordered.length > GROUP_PREVIEW ? (
        <div>
          <Button variant="text" size="sm" onClick={() => setShowAll((value) => !value)}>
            {showAll ? "Show fewer" : `Show all ${ordered.length} words`}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** Synonyms, antonyms, family and related vocabulary — hidden when empty. */
export function EntryRelations({
  relations,
  onOpen,
}: {
  relations: EntryRelation[];
  onOpen: (entryId: string) => void;
}) {
  const sections = GROUPS.map((group) => ({
    ...group,
    items: relations.filter((relation) => relation.type === group.type),
  })).filter((group) => group.items.length > 0);

  if (sections.length === 0) return null;

  return (
    <Section
      title="Synonyms & related words"
      description="Relationships recorded in the source dictionary."
    >
      <Card padding="md" className="flex flex-col gap-5">
        {sections.map((group) => (
          <RelationGroup
            key={group.type}
            title={group.title}
            items={group.items}
            onOpen={onOpen}
          />
        ))}
      </Card>
    </Section>
  );
}


