import type { Metadata } from "next";
import { DictionaryPage } from "@/modules/dictionary/ui/DictionaryPage";

export const metadata: Metadata = { title: "Dictionary" };

/** Thin route: all page content lives in the dictionary module. */
export default function Page() {
  return <DictionaryPage />;
}
