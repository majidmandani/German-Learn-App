import type { Metadata } from "next";
import { PatternsPage } from "@/modules/patterns/ui/PatternsPage";

export const metadata: Metadata = { title: "Sentence Patterns" };

/** Thin route: all sentence-pattern content lives in the patterns module. */
export default function Page() {
  return <PatternsPage />;
}
