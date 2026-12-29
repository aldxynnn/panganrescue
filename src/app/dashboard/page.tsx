import {
  DashboardOverviewView,
  type DashboardOverviewListing,
} from "@/components/features/dashboard/dashboard-overview-view";
import { requirePageUser } from "@/lib/auth/page-guard";
import type { EsgSourceListing } from "@/lib/domain/esg-certificate";
import { resolveExpiryStatus } from "@/lib/domain/expiry";

import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const { user, profile, supabase } = await requirePageUser("/login");
  const now = new Date();
  const nowIso = now.toISOString();
  const role: UserRole = profile?.role ?? "recipient";
  const shouldLoadDonorEsg = role === "donor" || role === "admin";

  const donor = role === "donor",
    courier = role === "courier",
    recipient = role === "recipient",
    admin = role === "admin";
  const listingFields =
    "id,title,food_category,image_url,storage_type,quantity_portions,weight_kg,safe_until,status,pickup_address" as const;
  const open = supabase
    .from("surplus_listings")
    .select(listingFields, { count: "exact" })
    .in("status", ["available", "urgent"])
    .gt("safe_until", nowIso)
    .order("safe_until")
    .limit(6);
  const jobs = supabase
    .from("claims")
    .select("listing_id,status,claimed_portions,courier_id", { count: "exact" })
    .in("status", ["claimed", "en_route", "picked_up"])
    .order("claimed_at", { ascending: false })
    .limit(12);
  const completed = supabase
    .from("claims")
    .select("id", { head: true, count: "exact" })
    .eq("status", "delivered");
  const [available, tasks, verified, done, deliveredListingsResult] = await Promise.all([
    donor ? open.eq("donor_id", user.id) : open,
    recipient ? jobs.eq("recipient_id", user.id) : courier ? jobs.eq("courier_id", user.id) : null,
    admin
      ? supabase.from("profiles").select("id", { count: "exact", head: true }).eq("verified", false)
      : null,
    donor
      ? supabase
          .from("surplus_listings")
          .select("id", { count: "exact", head: true })
          .eq("status", "delivered")
          .eq("donor_id", user.id)
      : recipient
        ? completed.eq("recipient_id", user.id)
        : courier
          ? completed.eq("courier_id", user.id)
          : completed,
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

  const queue = courier
    ? await supabase
        .from("claims")
        .select("listing_id,status,claimed_portions,courier_id", { count: "exact" })
        .eq("status", "claimed")
        .is("courier_id", null)
        .order("claimed_at")
        .limit(12)
    : null;
  const taskRows = [...(tasks?.data ?? []), ...(queue?.data ?? [])];
  const related = taskRows.length
    ? await supabase
        .from("surplus_listings")
        .select(listingFields)
        .in(
          "id",
          taskRows.map((c) => c.listing_id),
        )
    : null;
  const relevant = taskRows.flatMap((c) => {
    const meal = related?.data?.find((l) => l.id === c.listing_id);
    return meal && (c.courier_id || !courier || new Date(meal.safe_until) > now)
      ? [{ ...meal, quantity_portions: c.claimed_portions, task: c.status }]
      : [];
  });
  const activeListings: DashboardOverviewListing[] = (available.data ?? []).filter(
    (item) => resolveExpiryStatus(item.status, item.safe_until, now) !== "expired",
  );
  return (
    <DashboardOverviewView
      role={role}
      activeListings={activeListings}
      tasks={relevant}
      activeCount={available.count}
      assignedCount={tasks?.count ?? null}
      queueCount={queue?.count ?? null}
      pendingCount={verified?.count ?? null}
      deliveredCount={done.count}
      loadError={
        !!(
          available.error ||
          tasks?.error ||
          queue?.error ||
          related?.error ||
          verified?.error ||
          done.error
        )
      }
      initialNowIso={nowIso}
      donorOrganization={profile?.organization_name ?? profile?.full_name ?? null}
      donorCoordinator={profile?.full_name ?? null}
      donorDeliveredListings={donorDeliveredListings}
    />
  );
}
