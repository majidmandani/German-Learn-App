import type { Metadata } from "next";
import { ModulePlaceholder, PageContainer, PageHeader } from "@/ui";

export const metadata: Metadata = { title: "Settings" };

/** Settings destination. No preferences are stored or editable yet. */
export default function SettingsPage() {
  return (
    <PageContainer className="flex flex-col gap-8">
      <PageHeader
        title="Settings"
        description="Language direction, audio and speech preferences, appearance, and management of the data stored on this device."
      />
      <ModulePlaceholder
        module="Settings"
        description="No preferences are stored yet. The data layer will provide a typed, validated settings record first; there is nothing to change at this stage."
        plannedFor="Phase B"
      />
    </PageContainer>
  );
}
