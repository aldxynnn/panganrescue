import type { SupabaseClient } from "@supabase/supabase-js";
import { computeRemainingMs, resolveExpiryStatus, resolveVisualUrgency } from "@/lib/domain/expiry";
import type {
  CreateListingInput,
  ListingsQueryInput,
  UpdateListingInput,
} from "@/lib/validators/listing";
import type {
  ClaimStatus,
  Database,
  ListingStatus,
  OrganizationType,
  SurplusListingRow,
  UserRole,
  VisualUrgency,
} from "@/types/database";

export type AppSupabaseClient = SupabaseClient<Database>;

export interface ProfileSummary {
  id: string;
  full_name: string;
  organization_name: string | null;
  organization_type: OrganizationType;
  verified: boolean;
  phone: string | null;
  address: string | null;
  latitude?: number | null;
  longitude?: number | null;
}

export interface ActiveClaimSummary {
  id: string;
  handover_code: string;
  status: ClaimStatus;
  claimed_portions: number;
  recipient_id: string;
  courier_id: string | null;
  delivered_at?: string | null;
}

export interface EnrichedSurplusListing extends SurplusListingRow {
  effective_status: ListingStatus;
  visual_urgency: VisualUrgency;
  remaining_ms: number;
  latitude: number | null;
  longitude: number | null;
  donor: ProfileSummary | null;
  active_claim: ActiveClaimSummary | null;
}

export class ServiceError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

/**
 * Extracts latitude/longitude from GeoJSON Point, WKT POINT, or PostGIS EWKB hex string.
 */
export function parseGeographyPoint(
  location: unknown,
): { latitude: number; longitude: number } | null {
  if (!location) {
    return null;
  }

  if (typeof location === "object") {
    const candidate = location as { type?: unknown; coordinates?: unknown };
    if (
      candidate.type === "Point" &&
      Array.isArray(candidate.coordinates) &&
      candidate.coordinates.length >= 2
    ) {
      const lng = Number(candidate.coordinates[0]);
      const lat = Number(candidate.coordinates[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { latitude: lat, longitude: lng };
      }
    }
    return null;
  }

  if (typeof location !== "string") {
    return null;
  }

  const trimmed = location.trim();

  // WKT / EWKT: "SRID=4326;POINT(106.8342 -6.1823)" or "POINT(106.8342 -6.1823)"
  const wktMatch = /POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)/i.exec(trimmed);
  if (wktMatch) {
    const lng = Number(wktMatch[1]);
    const lat = Number(wktMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { latitude: lat, longitude: lng };
    }
  }

  // PostGIS EWKB Hex (e.g. 0101000020E6100000...)
  if (/^[0-9a-fA-F]+$/.test(trimmed) && trimmed.length >= 42 && trimmed.length % 2 === 0) {
    const byteLength = trimmed.length / 2;
    const buffer = new ArrayBuffer(byteLength);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Number.parseInt(trimmed.slice(i * 2, i * 2 + 2), 16);
    }

    const view = new DataView(buffer);
    const littleEndian = view.getUint8(0) === 1;
    const rawType = view.getUint32(1, littleEndian);
    const hasSrid = (rawType & 0x20000000) !== 0;
    const geomType = rawType & 0x000000ff;
    const coordOffset = hasSrid ? 9 : 5;

    if (geomType === 1 && byteLength >= coordOffset + 16) {
      const lng = view.getFloat64(coordOffset, littleEndian);
      const lat = view.getFloat64(coordOffset + 8, littleEndian);
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        return { latitude: lat, longitude: lng };
      }
    }
  }

  return null;
}

function enrichListingRow(
  row: SurplusListingRow,
  donor: ProfileSummary | null,
  activeClaim: ActiveClaimSummary | null,
  now: Date,
): EnrichedSurplusListing {
  const coords = parseGeographyPoint(row.location);
  return {
    ...row,
    weight_kg: Number(row.weight_kg),
    effective_status: resolveExpiryStatus(row.status, row.safe_until, now),
    visual_urgency: resolveVisualUrgency(row.safe_until, now),
    remaining_ms: computeRemainingMs(row.safe_until, now),
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    donor,
    active_claim: activeClaim,
  };
}

export async function fetchProfileSummaries(
  supabase: AppSupabaseClient,
  profileIds: readonly string[],
): Promise<Map<string, ProfileSummary>> {
  const uniqueIds = Array.from(new Set(profileIds.filter((id) => id.length > 0)));
  const map = new Map<string, ProfileSummary>();
  if (uniqueIds.length === 0) {
    return map;
  }

  const [directoryResult, scopedResult] = await Promise.all([
    supabase.rpc("get_profile_directory", { p_ids: uniqueIds }),
    supabase
      .from("profiles")
      .select(
        "id, full_name, organization_name, organization_type, verified, phone, address, location",
      )
      .in("id", uniqueIds),
  ]);

  // Anonymous callers do not have execute/select permission on profiles directory (RLS by design)
  if (!directoryResult.error && Array.isArray(directoryResult.data)) {
    for (const row of directoryResult.data) {
      map.set(row.id, {
        id: row.id,
        full_name: row.full_name,
        organization_name: row.organization_name,
        organization_type: row.organization_type,
        verified: row.verified,
        phone: null,
        address: null,
        latitude: null,
        longitude: null,
      });
    }
  }

  if (!scopedResult.error && scopedResult.data) {
    for (const row of scopedResult.data) {
      const coords = parseGeographyPoint(row.location);
      map.set(row.id, {
        id: row.id,
        full_name: row.full_name,
        organization_name: row.organization_name,
        organization_type: row.organization_type,
        verified: row.verified,
        phone: row.phone,
        address: row.address,
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      });
    }
  }

  return map;
}

async function fetchActiveClaimsByListing(
  supabase: AppSupabaseClient,
  listingIds: readonly string[],
): Promise<Map<string, ActiveClaimSummary>> {
  const uniqueIds = Array.from(new Set(listingIds.filter((id) => id.length > 0)));
  const map = new Map<string, ActiveClaimSummary>();
  if (uniqueIds.length === 0) {
    return map;
  }

  const { data, error } = await supabase
    .from("claims")
    .select(
      "id, listing_id, handover_code, status, claimed_portions, recipient_id, courier_id, delivered_at",
    )
    .in("listing_id", uniqueIds)
    .neq("status", "cancelled");

  if (error || !data) {
    return map;
  }

  for (const row of data) {
    map.set(row.listing_id, {
      id: row.id,
      handover_code: row.handover_code,
      status: row.status,
      claimed_portions: row.claimed_portions,
      recipient_id: row.recipient_id,
      courier_id: row.courier_id,
      delivered_at: row.delivered_at,
    });
  }

  return map;
}

export async function listSurplusListings(
  supabase: AppSupabaseClient,
  query: ListingsQueryInput,
  options: { donorId?: string } = {},
): Promise<EnrichedSurplusListing[]> {
  const isMine = query.mine === "true";
  const includeExpired = query.include_expired === "true" || isMine;
  const limit = query.limit ?? 50;

  let builder = supabase
    .from("surplus_listings")
    .select("*")
    .order(isMine ? "created_at" : "safe_until", { ascending: !isMine })
    .limit(limit);

  if (isMine && options.donorId) {
    builder = builder.eq("donor_id", options.donorId);
  } else if (!includeExpired) {
    builder = builder
      .in("status", ["available", "urgent"])
      .gt("safe_until", new Date().toISOString());
  }

  if (query.storage_type) {
    builder = builder.eq("storage_type", query.storage_type);
  }

  if (query.food_category) {
    builder = builder.eq("food_category", query.food_category);
  }

  const { data, error } = await builder;
  if (error) {
    throw new ServiceError(500, "LISTINGS_QUERY_FAILED", error.message);
  }

  const rows = data ?? [];
  const donorIds = rows.map((row) => row.donor_id);
  const listingIds = rows.map((row) => row.id);

  const [donorMap, activeClaimsMap] = await Promise.all([
    fetchProfileSummaries(supabase, donorIds),
    isMine ? fetchActiveClaimsByListing(supabase, listingIds) : Promise.resolve(new Map()),
  ]);

  const now = new Date();
  let enriched = rows.map((row) =>
    enrichListingRow(
      row,
      donorMap.get(row.donor_id) ?? null,
      activeClaimsMap.get(row.id) ?? null,
      now,
    ),
  );

  if (!includeExpired) {
    enriched = enriched.filter(
      (item) => item.effective_status === "available" || item.effective_status === "urgent",
    );
  }

  if (query.urgency) {
    if (query.urgency === "available") {
      enriched = enriched.filter(
        (item) => item.effective_status === "available" || item.effective_status === "urgent",
      );
    } else {
      enriched = enriched.filter((item) => item.visual_urgency === query.urgency);
    }
  }

  return enriched;
}

export async function getSurplusListingById(
  supabase: AppSupabaseClient,
  id: string,
): Promise<EnrichedSurplusListing> {
  const { data, error } = await supabase
    .from("surplus_listings")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw new ServiceError(500, "LISTING_FETCH_FAILED", error.message);
  }

  if (!data) {
    throw new ServiceError(404, "LISTING_NOT_FOUND", "Surplus listing not found.");
  }

  const [donorMap, activeClaimsMap] = await Promise.all([
    fetchProfileSummaries(supabase, [data.donor_id]),
    fetchActiveClaimsByListing(supabase, [data.id]),
  ]);

  return enrichListingRow(
    data,
    donorMap.get(data.donor_id) ?? null,
    activeClaimsMap.get(data.id) ?? null,
    new Date(),
  );
}

export async function createSurplusListing(
  supabase: AppSupabaseClient,
  donorId: string,
  input: CreateListingInput,
): Promise<EnrichedSurplusListing> {
  const now = new Date();
  const safeUntilIso = new Date(Date.parse(input.safeUntil)).toISOString();
  const initialStatus = resolveExpiryStatus("available", safeUntilIso, now);

  if (initialStatus === "expired") {
    throw new ServiceError(400, "INVALID_SAFE_UNTIL", "Safe-until deadline must be in the future.");
  }

  const normalizedImageUrl =
    input.imageUrl && input.imageUrl.trim().length > 0 ? input.imageUrl.trim() : null;
  const normalizedNotes =
    input.safetyNotes && input.safetyNotes.trim().length > 0 ? input.safetyNotes.trim() : null;

  const { data, error } = await supabase
    .from("surplus_listings")
    .insert({
      donor_id: donorId,
      title: input.title.trim(),
      food_category: input.foodCategory,
      storage_type: input.storageType,
      quantity_portions: input.quantityPortions,
      weight_kg: input.weightKg,
      safe_until: safeUntilIso,
      status: initialStatus,
      pickup_address: input.pickupAddress.trim(),
      location: `SRID=4326;POINT(${input.longitude} ${input.latitude})`,
      image_url: normalizedImageUrl,
      safety_notes: normalizedNotes,
    })
    .select("*")
    .single();

  if (error || !data) {
    throw new ServiceError(
      error?.code === "42501" ? 403 : 400,
      error?.code ?? "CREATE_LISTING_FAILED",
      error?.message ?? "Unable to create surplus listing.",
    );
  }

  const donorMap = await fetchProfileSummaries(supabase, [donorId]);
  return enrichListingRow(data, donorMap.get(donorId) ?? null, null, new Date());
}

export async function updateSurplusListing(
  supabase: AppSupabaseClient,
  listingId: string,
  actor: { id: string; role: UserRole },
  input: UpdateListingInput,
): Promise<EnrichedSurplusListing> {
  const { data: existing, error: fetchError } = await supabase
    .from("surplus_listings")
    .select("*")
    .eq("id", listingId)
    .maybeSingle();

  if (fetchError) {
    throw new ServiceError(500, "LISTING_FETCH_FAILED", fetchError.message);
  }

  if (!existing) {
    throw new ServiceError(404, "LISTING_NOT_FOUND", "Surplus listing not found.");
  }

  if (actor.role !== "admin" && existing.donor_id !== actor.id) {
    throw new ServiceError(403, "FORBIDDEN", "You can only modify your own surplus listings.");
  }

  if (existing.status === "picked_up" || existing.status === "delivered") {
    throw new ServiceError(
      409,
      "LISTING_IMMUTABLE",
      "Picked up or delivered listings can no longer be edited.",
    );
  }

  const now = new Date();
  const nextSafeUntil = input.safeUntil
    ? new Date(Date.parse(input.safeUntil)).toISOString()
    : existing.safe_until;

  let nextStatus: ListingStatus = existing.status;
  if (input.status === "cancelled") {
    if (existing.status === "claimed") {
      throw new ServiceError(
        409,
        "LISTING_ALREADY_CLAIMED",
        "Cancel the active claim before cancelling this claimed listing.",
      );
    }
    nextStatus = "cancelled";
  } else if (existing.status === "available" || existing.status === "urgent") {
    nextStatus = resolveExpiryStatus(existing.status, nextSafeUntil, now);
  }

  const updatePayload: Database["public"]["Tables"]["surplus_listings"]["Update"] = {
    status: nextStatus,
  };

  if (input.title !== undefined) updatePayload.title = input.title.trim();
  if (input.foodCategory !== undefined) updatePayload.food_category = input.foodCategory;
  if (input.storageType !== undefined) updatePayload.storage_type = input.storageType;
  if (input.quantityPortions !== undefined)
    updatePayload.quantity_portions = input.quantityPortions;
  if (input.weightKg !== undefined) updatePayload.weight_kg = input.weightKg;
  if (input.safeUntil !== undefined) updatePayload.safe_until = nextSafeUntil;
  if (input.pickupAddress !== undefined) updatePayload.pickup_address = input.pickupAddress.trim();
  if (input.latitude !== undefined && input.longitude !== undefined) {
    updatePayload.location = `SRID=4326;POINT(${input.longitude} ${input.latitude})`;
  }
  if (input.imageUrl !== undefined) {
    updatePayload.image_url =
      input.imageUrl && input.imageUrl.trim().length > 0 ? input.imageUrl.trim() : null;
  }
  if (input.safetyNotes !== undefined) {
    updatePayload.safety_notes =
      input.safetyNotes && input.safetyNotes.trim().length > 0 ? input.safetyNotes.trim() : null;
  }

  const { data: updated, error: updateError } = await supabase
    .from("surplus_listings")
    .update(updatePayload)
    .eq("id", listingId)
    .select("*")
    .single();

  if (updateError || !updated) {
    throw new ServiceError(
      updateError?.code === "42501" ? 403 : 400,
      updateError?.code ?? "UPDATE_LISTING_FAILED",
      updateError?.message ?? "Unable to update surplus listing.",
    );
  }

  const [donorMap, activeClaimsMap] = await Promise.all([
    fetchProfileSummaries(supabase, [updated.donor_id]),
    fetchActiveClaimsByListing(supabase, [updated.id]),
  ]);

  return enrichListingRow(
    updated,
    donorMap.get(updated.donor_id) ?? null,
    activeClaimsMap.get(updated.id) ?? null,
    new Date(),
  );
}
