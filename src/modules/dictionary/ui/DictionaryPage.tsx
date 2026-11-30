import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";
import { Badge } from "@/ui/primitives/Badge";

/**
 * Module 1 page shell. Route: `/dictionary`.
 * Contains only the header and an honest placeholder — no lookup, no
 * vocabulary storage, no review logic in this task.
 */
export function DictionaryPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Dictionary"
        description="Search German and English headwords in both directions, open full entries with senses and examples, and add words to your personal vocabulary list."
        meta={<Badge tone="neutral">Module 1</Badge>}
      />
      <ModulePlaceholder
        module="Dictionary"
        description="Only the page shell and navigation exist so far. Search, dictionary data import, vocabulary storage and spaced-repetition review are not implemented yet."
        plannedFor="Phase C"
      />
    </PageContainer>
  );
}
