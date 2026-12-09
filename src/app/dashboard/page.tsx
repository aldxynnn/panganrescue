import {
  DashboardOverviewView,
  type DashboardOverviewListing,
} from "@/components/features/dashboard/dashboard-overview-view";
import { requirePageUser } from "@/lib/auth/page-guard";
import type { EsgSourceListing } from "@/lib/domain/esg-certificate";
import { resolveExpiryStatus } from "@/lib/domain/expiry";
import { summarizeImpactEvents } from "@/lib/domain/impact";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, profile, supabase } = await requirePageUser("/login");
  const now = new Date();
  const nowIso = now.toISOString();
  const role: UserRole = profile?.role ?? "recipient";
  const shouldLoadDonorEsg = role === "donor" || role === "admin";

  const [{ data: listings, count: activeCount }, { data: impactEvents }, deliveredListingsResult] =
    await Promise.all([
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
      shouldLoadDonorEsg
        ? (() => {
            let query = supabase
              .from("surplus_listings")
              .select(
                "id, title, food_category, quantity_portions, weight_kg, status, created_at, updated_at",
              )
              .eq("status", "delivered")
              .order("updated_at", { ascending: false })
              .limit(100);
            if (role === "donor") {
              query = query.eq("donor_id", user.id);
            }
            return query;
          })()
        : Promise.resolve({ data: null }),
    ]);

  let donorDeliveredListings: EsgSourceListing[] = [];
  const deliveredRows = deliveredListingsResult.data ?? [];
  if (deliveredRows.length > 0) {
    const deliveredIds = deliveredRows.map((row) => row.id);
    const { data: deliveredClaims } = await supabase
      .from("claims")
      .select("listing_id, handover_code, claimed_portions, status, delivered_at")
      .in("listing_id", deliveredIds)
      .eq("status", "delivered");

    const claimByListing = new Map<
      string,
      {
        handover_code: string;
        claimed_portions: number;
        status: string;
        delivered_at: string | null;
      }
    >();
    for (const claim of deliveredClaims ?? []) {
      claimByListing.set(claim.listing_id, {
        handover_code: claim.handover_code,
        claimed_portions: claim.claimed_portions,
        status: claim.status,
        delivered_at: claim.delivered_at,
      });
    }

    donorDeliveredListings = deliveredRows.map((row) => ({
      id: row.id,
      title: row.title,
      food_category: row.food_category,
      quantity_portions: row.quantity_portions,
      weight_kg: Number(row.weight_kg),
      status: row.status,
      effective_status: "delivered",
      created_at: row.created_at,
      updated_at: row.updated_at,
      active_claim: claimByListing.get(row.id) ?? null,
    }));
  }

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

  return (
    <DashboardOverviewView
      role={role}
      activeListings={activeListings}
      totalActiveCount={totalActiveCount}
      impact={impact}
      initialNowIso={nowIso}
      donorOrganization={profile?.organization_name ?? profile?.full_name ?? null}
      donorCoordinator={profile?.full_name ?? null}
      donorDeliveredListings={donorDeliveredListings}
    />
  );
}
