import { CourierDeliveriesView } from "@/components/features/deliveries/courier-deliveries-view";
import { requirePageRole } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function CourierDeliveriesPage() {
  await requirePageRole(["courier", "admin"]);

  return <CourierDeliveriesView />;
}
