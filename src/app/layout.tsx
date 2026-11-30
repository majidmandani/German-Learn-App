import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Deutschwerk",
    template: "%s · Deutschwerk",
  },
  description:
    "German learning application: dictionary, pronunciation training, writing and listening, textbook library, and grammar.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-canvas text-ink antialiased">{children}</body>
    </html>
  );
}
