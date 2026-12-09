import {
  DashboardOverviewView,
  type DashboardOverviewListing,
} from "@/components/features/dashboard/dashboard-overview-view";
import { requirePageUser } from "@/lib/auth/page-guard";
import { resolveExpiryStatus } from "@/lib/domain/expiry";
import { summarizeImpactEvents } from "@/lib/domain/impact";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { profile, supabase } = await requirePageUser("/login");
  const now = new Date();
  const nowIso = now.toISOString();

  const [{ data: listings, count: activeCount }, { data: impactEvents }] = await Promise.all([
    supabase
      .from("surplus_listings")
      .select(
        "id, title, storage_type, quantity_portions, weight_kg, safe_until, status, pickup_address",
        { count: "exact" },
      )
      .in("status", ["available", "urgent"])
      .gt("safe_until", nowIso)
      .order("safe_until", { ascending: true })
      .limit(12),
    supabase.from("impact_events").select("weight_kg, portions, co2_saved_kg").limit(200),
  ]);

  const impact = summarizeImpactEvents(impactEvents ?? []);
  const activeListings: DashboardOverviewListing[] = (listings ?? [])
    .filter((item) => resolveExpiryStatus(item.status, item.safe_until, now) !== "expired")
    .map((item) => ({
      id: item.id,
      title: item.title,
      storage_type: item.storage_type,
      quantity_portions: item.quantity_portions,
      weight_kg: Number(item.weight_kg),
      safe_until: item.safe_until,
      pickup_address: item.pickup_address,
    }));

  const totalActiveCount =
    typeof activeCount === "number" && activeCount >= activeListings.length
      ? activeCount
      : activeListings.length;

  const role: UserRole = profile?.role ?? "recipient";

  return (
    <DashboardOverviewView
      role={role}
      activeListings={activeListings}
      totalActiveCount={totalActiveCount}
      impact={impact}
      initialNowIso={nowIso}
    />
  );
}
