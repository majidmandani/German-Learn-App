import type { Metadata } from "next";
import DashboardPage from "./_dashboard/DashboardPage";

export const metadata: Metadata = { title: "Dashboard" };

// The dashboard reads live statistics from the local database, so it must not
// be prerendered at build time with whatever the counts happened to be then.
export const dynamic = "force-dynamic";

/** Thin route: all dashboard content lives in `_dashboard/`. */
export default function Page() {
  return <DashboardPage />;
}
