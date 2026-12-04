import { DEMO_CORRIDOR_LISTINGS } from "@/lib/domain/demo-data";
import { computeRemainingMs, resolveExpiryStatus, resolveVisualUrgency } from "@/lib/domain/expiry";
import { haversineDistanceKm, sortListingsByUrgencyAndDistance } from "@/lib/domain/matching";
import type { NearbyListingsQueryInput } from "@/lib/validators/matching";
import {
  ServiceError,
  type AppSupabaseClient,
  type EnrichedSurplusListing,
  type ProfileSummary,
} from "@/services/listings";
import type { NearbySurplusListingRow } from "@/types/database";

export interface NearbySurplusListing extends EnrichedSurplusListing {
  distance_km: number | null;
}

async function fetchDonorSummariesForListings(
  supabase: AppSupabaseClient,
  donorIds: readonly string[],
): Promise<Map<string, ProfileSummary>> {
  const uniqueIds = Array.from(new Set(donorIds.filter((id) => id.length > 0)));
  const map = new Map<string, ProfileSummary>();
  if (uniqueIds.length === 0) {
    return map;
  }

  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, organization_name, organization_type, verified, phone, address")
    .in("id", uniqueIds);

  // Anonymous callers do not have SELECT permission on profiles (RLS by design)
  if (error || !data) {
    return map;
  }

  for (const row of data) {
    map.set(row.id, {
      id: row.id,
      full_name: row.full_name,
      organization_name: row.organization_name,
      organization_type: row.organization_type,
      verified: row.verified,
      phone: row.phone,
      address: row.address,
    });
  }

  return map;
}

function enrichNearbyRow(
  row: NearbySurplusListingRow,
  donor: ProfileSummary | null,
  now: Date,
): NearbySurplusListing {
  return {
    id: row.id,
    donor_id: row.donor_id,
    title: row.title,
    food_category: row.food_category,
    storage_type: row.storage_type,
    quantity_portions: row.quantity_portions,
    weight_kg: Number(row.weight_kg),
    safe_until: row.safe_until,
    status: row.status,
    pickup_address: row.pickup_address,
    location: null,
    image_url: row.image_url,
    safety_notes: row.safety_notes,
    created_at: row.created_at,
    updated_at: row.updated_at,
    effective_status: resolveExpiryStatus(row.status, row.safe_until, now),
    visual_urgency: resolveVisualUrgency(row.safe_until, now),
    remaining_ms: computeRemainingMs(row.safe_until, now),
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    distance_km: Number.isFinite(Number(row.distance_km)) ? Number(row.distance_km) : null,
    donor,
    active_claim: null,
  };
}

/**
 * Executes PostGIS ST_DWithin radius matching RPC and enriches urgency & donor metadata.
 */
export async function findNearbySurplusListings(
  supabase: AppSupabaseClient,
  query: NearbyListingsQueryInput,
): Promise<NearbySurplusListing[]> {
  const { data, error } = await supabase.rpc("find_nearby_surplus_listings", {
    p_lat: query.lat,
    p_lng: query.lng,
    p_radius_km: query.radiusKm,
    p_storage_type: query.storageType ?? null,
    p_food_category: query.foodCategory ?? null,
  });

  if (error) {
    throw new ServiceError(500, "NEARBY_MATCHING_FAILED", error.message);
  }

  const rows = (data ?? []) as NearbySurplusListingRow[];
  const donorMap = await fetchDonorSummariesForListings(
    supabase,
    rows.map((row) => row.donor_id),
  );

  const now = new Date();
  const enriched = rows
    .map((row) => enrichNearbyRow(row, donorMap.get(row.donor_id) ?? null, now))
    .filter((item) => item.effective_status === "available" || item.effective_status === "urgent");

  return sortListingsByUrgencyAndDistance(enriched, now);
}

/**
 * Deterministic demo-mode geospatial matching using Haversine distance & urgency-first sorting.
 */
export function getDemoNearbySurplusListings(
  query: NearbyListingsQueryInput,
  now: Date = new Date(),
): NearbySurplusListing[] {
  const createdIso = new Date(now.getTime() - 45 * 60_000).toISOString();

  const candidates: NearbySurplusListing[] = [];

  for (const seed of DEMO_CORRIDOR_LISTINGS) {
    if (query.storageType && seed.storage_type !== query.storageType) {
      continue;
    }
    if (query.foodCategory && seed.food_category !== query.foodCategory) {
      continue;
    }

    const distanceKm = haversineDistanceKm(query.lat, query.lng, seed.latitude, seed.longitude);
    if (distanceKm > query.radiusKm) {
      continue;
    }

    const safeUntil = new Date(now.getTime() + seed.minutesRemaining * 60_000).toISOString();
    const effectiveStatus = resolveExpiryStatus("available", safeUntil, now);
    if (effectiveStatus !== "available" && effectiveStatus !== "urgent") {
      continue;
    }

    candidates.push({
      id: seed.id,
      donor_id: seed.donor_id,
      title: seed.title,
      food_category: seed.food_category,
      storage_type: seed.storage_type,
      quantity_portions: seed.quantity_portions,
      weight_kg: seed.weight_kg,
      safe_until: safeUntil,
      status: effectiveStatus,
      pickup_address: seed.pickup_address,
      location: null,
      image_url: null,
      safety_notes: seed.safety_notes,
      created_at: createdIso,
      updated_at: createdIso,
      effective_status: effectiveStatus,
      visual_urgency: resolveVisualUrgency(safeUntil, now),
      remaining_ms: computeRemainingMs(safeUntil, now),
      latitude: seed.latitude,
      longitude: seed.longitude,
      distance_km: distanceKm,
      donor: seed.donor,
      active_claim: null,
    });
  }

  return sortListingsByUrgencyAndDistance(candidates, now);
}
