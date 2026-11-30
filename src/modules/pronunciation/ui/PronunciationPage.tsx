import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";
import { Badge } from "@/ui/primitives/Badge";

/**
 * Module 2 page shell. Route: `/pronunciation`.
 * No recording, playback or speech assessment exists in this task.
 */
export function PronunciationPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Pronunciation Training"
        description="Record yourself saying a target phrase, play the recording back, and compare it against a reference."
        meta={<Badge tone="neutral">Module 2</Badge>}
      />
      <ModulePlaceholder
        module="Pronunciation Training"
        description="Only the page shell and navigation exist so far. Microphone capture, audio playback, speech assessment and attempt history are not implemented yet."
        plannedFor="Phase E"
      />
    </PageContainer>
  );
}
