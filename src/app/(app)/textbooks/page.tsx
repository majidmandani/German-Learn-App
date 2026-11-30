import type { Metadata } from "next";
import { TextbookLibraryPage } from "@/modules/textbook/ui/TextbookLibraryPage";

export const metadata: Metadata = { title: "Textbook Library" };

/** Thin route: all page content lives in the textbook module. */
export default function Page() {
  return <TextbookLibraryPage />;
}
