import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";
import { Badge } from "@/ui/primitives/Badge";

/**
 * Module 4 page shell. Route: `/textbooks`.
 * No file import, parsing or reader exists in this task.
 */
export function TextbookLibraryPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Textbook Library"
        description="Import PDF and EPUB textbooks, browse them section by section, and keep your reading position as you work through them."
        meta={<Badge tone="neutral">Module 4</Badge>}
      />
      <ModulePlaceholder
        module="Textbook Library"
        description="Only the page shell and navigation exist so far. File importing, document parsing, the section tree and the reader are not implemented yet."
        plannedFor="Phase G"
      />
    </PageContainer>
  );
}
