import { computeRemainingMs, resolveExpiryStatus, resolveVisualUrgency } from "@/lib/domain/expiry";
import type { ClaimTransitionInput, ClaimsQueryInput } from "@/lib/validators/claim";
import type { ClaimListingInput } from "@/lib/validators/listing";
import {
  fetchProfileSummaries,
  parseGeographyPoint,
  ServiceError,
  type AppSupabaseClient,
  type ProfileSummary,
} from "@/services/listings";
import type {
  ClaimRow,
  ListingStatus,
  SafetyChecklist,
  StorageType,
  SurplusListingRow,
  UserRole,
  VisualUrgency,
} from "@/types/database";

export interface ClaimListingSummary {
  id: string;
  donor_id: string;
  title: string;
  food_category: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  safe_until: string;
  status: ListingStatus;
  effective_status: ListingStatus;
  visual_urgency: VisualUrgency;
  remaining_ms: number;
  pickup_address: string;
  latitude: number | null;
  longitude: number | null;
  image_url: string | null;
  safety_notes: string | null;
}

export interface EnrichedClaim extends ClaimRow {
  listing: ClaimListingSummary | null;
  donor: ProfileSummary | null;
  recipient: ProfileSummary | null;
  courier: ProfileSummary | null;
}

export function mapPgErrorToHttp(error: { code?: string; message: string }): {
  status: number;
  code: string;
  message: string;
} {
  const code = error.code ?? "DATABASE_ERROR";
  if (code === "42501") {
    return { status: 403, code, message: error.message };
  }
  if (code === "P0002") {
    return { status: 404, code, message: error.message };
  }
  if (code === "22023") {
    return { status: 400, code, message: error.message };
  }
  if (code === "P0001") {
    return { status: 409, code, message: error.message };
  }
  return { status: 409, code, message: error.message };
}

/**
 * Redacts the handover verification code when returning claims to couriers,
 * ensuring couriers must physically scan or enter the code from the donor/recipient.
 */
export function redactHandoverCodeForActor<T extends { handover_code: string }>(
  claim: T,
  actorRole: UserRole,
): T {
  if (actorRole !== "courier") {
    return claim;
  }
  return {
    ...claim,
    handover_code: "",
  };
}

function normalizeSafetyChecklist(raw: unknown): SafetyChecklist {
  if (!raw || typeof raw !== "object") {
    return {
      packaging_intact: false,
      no_spoilage_odor: false,
      temperature_verified: false,
    };
  }
  const obj = raw as Record<string, unknown>;
  return {
    packaging_intact: obj.packaging_intact === true,
    no_spoilage_odor: obj.no_spoilage_odor === true,
    temperature_verified: obj.temperature_verified === true,
    allergen_labeled: typeof obj.allergen_labeled === "boolean" ? obj.allergen_labeled : undefined,
    notes: typeof obj.notes === "string" ? obj.notes : undefined,
    cancel_reason: typeof obj.cancel_reason === "string" ? obj.cancel_reason : undefined,
  };
}

function enrichListingSummary(row: SurplusListingRow, now: Date): ClaimListingSummary {
  const coords = parseGeographyPoint(row.location);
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
    effective_status: resolveExpiryStatus(row.status, row.safe_until, now),
    visual_urgency: resolveVisualUrgency(row.safe_until, now),
    remaining_ms: computeRemainingMs(row.safe_until, now),
    pickup_address: row.pickup_address,
    latitude: coords?.latitude ?? null,
    longitude: coords?.longitude ?? null,
    image_url: row.image_url,
    safety_notes: row.safety_notes,
  };
}

export async function listClaims(
  supabase: AppSupabaseClient,
  actor: { id: string; role: UserRole },
  query: ClaimsQueryInput,
): Promise<EnrichedClaim[]> {
  let builder = supabase
    .from("claims")
    .select("*")
    .order("claimed_at", { ascending: false })
    .limit(60);

  if (query.status) {
    builder = builder.eq("status", query.status);
  }

  if (query.scope === "available_pickups") {
    builder = builder.eq("status", "claimed").is("courier_id", null);
  } else if (query.scope === "mine") {
    if (actor.role === "recipient") {
      builder = builder.eq("recipient_id", actor.id);
    } else if (actor.role === "courier") {
      builder = builder.eq("courier_id", actor.id);
    } else if (actor.role === "donor") {
      const { data: donorListings } = await supabase
        .from("surplus_listings")
        .select("id")
        .eq("donor_id", actor.id);
      const listingIds = (donorListings ?? []).map((item) => item.id);
      if (listingIds.length === 0) {
        return [];
      }
      builder = builder.in("listing_id", listingIds);
    }
  } else if (query.scope === "donor") {
    const { data: donorListings } = await supabase
      .from("surplus_listings")
      .select("id")
      .eq("donor_id", actor.id);
    const listingIds = (donorListings ?? []).map((item) => item.id);
    if (listingIds.length === 0) {
      return [];
    }
    builder = builder.in("listing_id", listingIds);
  }

  const { data: claims, error } = await builder;
  if (error) {
    throw new ServiceError(500, "CLAIMS_QUERY_FAILED", error.message);
  }

  const claimRows = claims ?? [];
  if (claimRows.length === 0) {
    return [];
  }

  const listingIds = Array.from(new Set(claimRows.map((claim) => claim.listing_id)));
  const { data: listings } = await supabase
    .from("surplus_listings")
    .select("*")
    .in("id", listingIds);

  const now = new Date();
  const listingMap = new Map<string, ClaimListingSummary>();
  const profileIds = new Set<string>();

  for (const listing of listings ?? []) {
    listingMap.set(listing.id, enrichListingSummary(listing, now));
    profileIds.add(listing.donor_id);
  }

  for (const claim of claimRows) {
    profileIds.add(claim.recipient_id);
    if (claim.courier_id) {
      profileIds.add(claim.courier_id);
    }
  }

  const profileMap = await fetchProfileSummaries(supabase, Array.from(profileIds));

  const enriched = claimRows.map((claim) => {
    const listing = listingMap.get(claim.listing_id) ?? null;
    const donor = listing ? (profileMap.get(listing.donor_id) ?? null) : null;
    const recipient = profileMap.get(claim.recipient_id) ?? null;
    const courier = claim.courier_id ? (profileMap.get(claim.courier_id) ?? null) : null;

    return redactHandoverCodeForActor(
      {
        ...claim,
        safety_checklist: normalizeSafetyChecklist(claim.safety_checklist),
        listing,
        donor,
        recipient,
        courier,
      },
      actor.role,
    );
  });

  // Hide expired unclaimed pickups from courier available queue
  if (query.scope === "available_pickups") {
    return enriched.filter((item) => item.listing !== null && item.listing.remaining_ms > 0);
  }

  return enriched;
}

export async function createClaim(
  supabase: AppSupabaseClient,
  input: ClaimListingInput,
): Promise<ClaimRow> {
  const { data, error } = await supabase.rpc("claim_surplus_listing", {
    p_listing_id: input.listingId,
    p_portions: input.portions,
  });

  if (error || !data) {
    const mapped = mapPgErrorToHttp(
      error ?? { code: "CLAIM_FAILED", message: "Unable to claim listing." },
    );
    throw new ServiceError(mapped.status, mapped.code, mapped.message);
  }

  return {
    ...data,
    safety_checklist: normalizeSafetyChecklist(data.safety_checklist),
  };
}

export async function transitionClaim(
  supabase: AppSupabaseClient,
  claimId: string,
  input: ClaimTransitionInput,
): Promise<ClaimRow> {
  let result: { data: ClaimRow | null; error: { code?: string; message: string } | null };

  switch (input.action) {
    case "assign_courier": {
      result = await supabase.rpc("assign_courier_to_claim", {
        p_claim_id: claimId,
      });
      break;
    }
    case "pickup": {
      const normalizedPhoto =
        input.photoUrl && input.photoUrl.trim().length > 0 ? input.photoUrl.trim() : null;
      result = await supabase.rpc("confirm_claim_pickup", {
        p_claim_id: claimId,
        p_handover_code: input.handoverCode,
        p_safety_checklist: input.safetyChecklist,
        p_photo_url: normalizedPhoto,
      });
      break;
    }
    case "deliver": {
      const normalizedPhoto =
        input.photoUrl && input.photoUrl.trim().length > 0 ? input.photoUrl.trim() : null;
      const podLat =
        typeof input.podLat === "number" && Number.isFinite(input.podLat) ? input.podLat : null;
      const podLng =
        typeof input.podLng === "number" && Number.isFinite(input.podLng) ? input.podLng : null;
      result = await supabase.rpc("confirm_claim_delivery", {
        p_claim_id: claimId,
        p_photo_url: normalizedPhoto,
        ...(podLat !== null && podLng !== null ? { p_pod_lat: podLat, p_pod_lng: podLng } : {}),
      });
      break;
    }
    case "cancel": {
      result = await supabase.rpc("cancel_claim", {
        p_claim_id: claimId,
        p_reason: input.reason ?? null,
      });
      break;
    }
  }

  if (result.error || !result.data) {
    const mapped = mapPgErrorToHttp(
      result.error ?? { code: "TRANSITION_FAILED", message: "Unable to transition claim." },
    );
    throw new ServiceError(mapped.status, mapped.code, mapped.message);
  }

  return {
    ...result.data,
    safety_checklist: normalizeSafetyChecklist(result.data.safety_checklist),
  };
}
