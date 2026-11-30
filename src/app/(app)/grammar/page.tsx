import type { Metadata } from "next";
import { GrammarPage } from "@/modules/grammar/ui/GrammarPage";

export const metadata: Metadata = { title: "Grammar & Sentence Structure" };

/** Thin route: all page content lives in the grammar module. */
export default function Page() {
  return <GrammarPage />;
}
