import type { ReactNode } from "react";
import { DashboardShell } from "@/components/features/dashboard/dashboard-shell";
import { requirePageUser } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, profile } = await requirePageUser("/login");

  return (
    <DashboardShell userId={user.id} profile={profile} email={user.email ?? null}>
      {children}
    </DashboardShell>
  );
}
