import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";
import { Badge } from "@/ui/primitives/Badge";

/**
 * Module 3 page shell. Route: `/writing-listening`.
 * No exercises, submissions or AI evaluation exist in this task.
 */
export function WritingListeningPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Writing & Listening"
        description="Answer writing prompts and listening tasks, then review the feedback and corrections recorded for each attempt."
        meta={<Badge tone="neutral">Module 3</Badge>}
      />
      <ModulePlaceholder
        module="Writing & Listening"
        description="Only the page shell and navigation exist so far. Exercises, audio prompts, submissions and evaluation feedback are not implemented yet."
        plannedFor="Phase F"
      />
    </PageContainer>
  );
}
