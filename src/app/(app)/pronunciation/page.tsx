import type { Metadata } from "next";
import { PronunciationPage } from "@/modules/pronunciation/ui/PronunciationPage";

export const metadata: Metadata = { title: "Pronunciation Training" };

/** Thin route: all page content lives in the pronunciation module. */
export default function Page() {
  return <PronunciationPage />;
}
