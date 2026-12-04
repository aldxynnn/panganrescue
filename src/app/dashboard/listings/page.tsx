import { DonorListingsView } from "@/components/features/listings/donor-listings-view";
import { requirePageRole } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function DonorListingsPage() {
  await requirePageRole(["donor", "admin"]);

  return <DonorListingsView />;
}
