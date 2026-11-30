import type { Metadata } from "next";
import { WritingListeningPage } from "@/modules/writing-listening/ui/WritingListeningPage";

export const metadata: Metadata = { title: "Writing & Listening" };

/** Thin route: all page content lives in the writing & listening module. */
export default function Page() {
  return <WritingListeningPage />;
}
