import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Dashboard } from "@/components/Dashboard";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const s = await getSession();
  if (!s) redirect("/#start");
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}
