import { CreateListingForm } from "@/components/features/listings/create-listing-form";
import { requirePageRole } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function NewListingPage() {
  const { profile } = await requirePageRole(["donor", "admin"]);

  return <CreateListingForm defaultAddress={profile.address} />;
}
