import { AdminOrganizationsView } from "@/components/features/admin/admin-organizations-view";
import { requirePageRole } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function AdminVerificationPage() {
  await requirePageRole(["admin"], "/login");

  return <AdminOrganizationsView />;
}
