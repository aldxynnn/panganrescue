import {
  AdminOperationsConsole,
  type AdminConsoleTab,
} from "@/components/features/admin/admin-operations-console";
import { requirePageRole } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

interface AdminVerificationPageProps {
  searchParams?: Promise<{ tab?: string }>;
}

export default async function AdminVerificationPage({ searchParams }: AdminVerificationPageProps) {
  await requirePageRole(["admin"], "/login");

  const resolvedParams = searchParams ? await searchParams : undefined;
  const initialTab: AdminConsoleTab = resolvedParams?.tab === "audit" ? "audit" : "organizations";

  return <AdminOperationsConsole initialTab={initialTab} />;
}
