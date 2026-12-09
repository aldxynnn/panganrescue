import { computeRemainingMs, URGENT_WINDOW_MS } from "@/lib/domain/expiry";
import { haversineDistanceKm, type GeoCoordinate } from "@/lib/domain/matching";
import type { Locale } from "@/lib/i18n/types";
import { parseGeographyPoint } from "@/services/listings";

export const URGENT_ALERT_STORAGE_KEY = "pr_urgent_alerts_opt_in";

export interface IncomingRealtimeListingPayload {
  id?: unknown;
  title?: unknown;
  status?: unknown;
  safe_until?: unknown;
  quantity_portions?: unknown;
  weight_kg?: unknown;
  pickup_address?: unknown;
  location?: unknown;
  latitude?: unknown;
  longitude?: unknown;
}

export interface UrgentSurplusAlertItem {
  id: string;
  title: string;
  pickupAddress: string;
  portions: number;
  weightKg: number;
  safeUntil: string;
  remainingMs: number;
  distanceKm: number;
  latitude: number;
  longitude: number;
  receivedAt: string;
}

export type UrgentAlertEvaluation =
  | { match: true; alert: UrgentSurplusAlertItem }
  | {
      match: false;
      reason:
        | "invalid_payload"
        | "inactive_status"
        | "expired"
        | "not_urgent"
        | "missing_coordinates"
        | "outside_radius";
    };

/**
 * Evaluates whether a newly inserted surplus listing qualifies for an Urgent Surplus Alert:
 * - Active status (`available` or `urgent`)
 * - Remaining safe window strictly > 0 and < 2 hours
 * - Within the active search radius (`distanceKm <= radiusKm`)
 */
export function evaluateUrgentSurplusAlert(params: {
  listing: IncomingRealtimeListingPayload;
  center: GeoCoordinate;
  radiusKm: number;
  now?: Date;
}): UrgentAlertEvaluation {
  const { listing, center, radiusKm, now = new Date() } = params;

  const id = typeof listing.id === "string" ? listing.id.trim() : "";
  const title = typeof listing.title === "string" ? listing.title.trim() : "";
  const status = typeof listing.status === "string" ? listing.status.trim() : "";
  const safeUntil = typeof listing.safe_until === "string" ? listing.safe_until.trim() : "";

  if (!id || !title || !safeUntil) {
    return { match: false, reason: "invalid_payload" };
  }

  if (status !== "available" && status !== "urgent") {
    return { match: false, reason: "inactive_status" };
  }

  const remainingMs = computeRemainingMs(safeUntil, now);
  if (remainingMs <= 0) {
    return { match: false, reason: "expired" };
  }

  if (remainingMs >= URGENT_WINDOW_MS) {
    return { match: false, reason: "not_urgent" };
  }

  let coords: GeoCoordinate | null = null;
  if (
    typeof listing.latitude === "number" &&
    typeof listing.longitude === "number" &&
    Number.isFinite(listing.latitude) &&
    Number.isFinite(listing.longitude)
  ) {
    coords = { latitude: listing.latitude, longitude: listing.longitude };
  } else if (listing.location !== undefined && listing.location !== null) {
    coords = parseGeographyPoint(listing.location);
  }

  if (!coords) {
    return { match: false, reason: "missing_coordinates" };
  }

  const distanceKm = haversineDistanceKm(
    center.latitude,
    center.longitude,
    coords.latitude,
    coords.longitude,
  );

  if (distanceKm > radiusKm) {
    return { match: false, reason: "outside_radius" };
  }

  const portions =
    typeof listing.quantity_portions === "number" && Number.isFinite(listing.quantity_portions)
      ? Math.max(1, Math.round(listing.quantity_portions))
      : 1;
  const weightKg =
    typeof listing.weight_kg === "number" && Number.isFinite(listing.weight_kg)
      ? Math.max(0.1, Number(listing.weight_kg))
      : Number(listing.weight_kg ?? 0) || 0;
  const pickupAddress =
    typeof listing.pickup_address === "string" ? listing.pickup_address.trim() : "";

  return {
    match: true,
    alert: {
      id,
      title,
      pickupAddress,
      portions,
      weightKg,
      safeUntil,
      remainingMs,
      distanceKm,
      latitude: coords.latitude,
      longitude: coords.longitude,
      receivedAt: now.toISOString(),
    },
  };
}

export function formatAlertRemainingShort(remainingMs: number, locale: Locale): string {
  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0) {
    return locale === "en" ? `${hours}h ${minutes}m` : `${hours}j ${minutes}m`;
  }
  return `${minutes}m`;
}
