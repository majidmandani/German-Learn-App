import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";
import { Badge } from "@/ui/primitives/Badge";

/**
 * Module 5 page shell. Route: `/grammar`.
 * No topics, patterns or sentence exercises exist in this task.
 */
export function GrammarPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Grammar & Sentence Structure"
        description="Work through grammar topics from A1 to C1 and build sentences from reusable patterns with their translations."
        meta={<Badge tone="neutral">Module 5</Badge>}
      />
      <ModulePlaceholder
        module="Grammar & Sentence Structure"
        description="Only the page shell and navigation exist so far. Grammar topics, rules, sentence patterns and construction exercises are not implemented yet."
        plannedFor="Phase H"
      />
    </PageContainer>
  );
}
