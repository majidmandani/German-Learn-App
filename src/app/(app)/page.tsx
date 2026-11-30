import type { Metadata } from "next";
import DashboardPage from "./_dashboard/DashboardPage";

export const metadata: Metadata = { title: "Dashboard" };

/** Thin route: all dashboard content lives in `_dashboard/`. */
export default function Page() {
  return <DashboardPage />;
}
