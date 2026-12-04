import { ClaimsTrackerView } from "@/components/features/claims/claims-tracker-view";
import { requirePageUser } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function ClaimsPage() {
  await requirePageUser("/login");

  return <ClaimsTrackerView />;
}
