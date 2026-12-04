import { URGENT_WINDOW_MS, computeRemainingMs } from "@/lib/domain/expiry";

export interface GeoCoordinate {
  latitude: number;
  longitude: number;
}

export interface CorridorPreset extends GeoCoordinate {
  id: string;
  label: string;
}

export const DEFAULT_SEARCH_COORDINATES: CorridorPreset = {
  id: "jakarta",
  label: "Jakarta Pusat",
  latitude: -6.1944,
  longitude: 106.8229,
};

export const CORRIDOR_PRESETS: readonly CorridorPreset[] = [
  DEFAULT_SEARCH_COORDINATES,
  {
    id: "tangerang",
    label: "Tangerang / BSD",
    latitude: -6.3016,
    longitude: 106.6524,
  },
  {
    id: "bandung",
    label: "Kota Bandung",
    latitude: -6.9178,
    longitude: 107.6094,
  },
] as const;

export const RADIUS_OPTIONS_KM = [3, 5, 10, 25] as const;
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 100;
export const DEFAULT_RADIUS_KM = 15;

const EARTH_RADIUS_KM = 6371;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Great-circle Haversine distance in kilometers, rounded to 2 decimals.
 */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return 0;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return roundTwoDecimals(EARTH_RADIUS_KM * c);
}

/**
 * Formats distance cleanly for JetBrains Mono tabular telemetry badges.
 */
export function formatDistanceKm(distanceKm: number | null | undefined): string {
  if (distanceKm === null || distanceKm === undefined || !Number.isFinite(distanceKm)) {
    return "—";
  }
  if (distanceKm < 0) {
    return "—";
  }
  if (distanceKm < 0.1) {
    return "< 100 m";
  }
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

export interface PrioritizableListing {
  safe_until: string;
  distance_km: number | null;
}

/**
 * Computes a deterministic urgency-weighted score (higher = dispatched first).
 * Listings within 2 hours of expiry strictly outrank non-urgent listings;
 * expired listings receive a negative score so they sink below active items.
 */
export function computeRescuePriorityScore(
  item: PrioritizableListing,
  now: Date = new Date(),
): number {
  const remainingMs = computeRemainingMs(item.safe_until, now);
  if (remainingMs <= 0) {
    return -1_000_000 + remainingMs / 1000;
  }

  const isUrgent = remainingMs <= URGENT_WINDOW_MS;
  const urgencyTierBase = isUrgent ? 100_000 : 10_000;
  const distancePenalty =
    item.distance_km !== null && Number.isFinite(item.distance_km) ? item.distance_km * 10 : 5_000;
  const expiryBonus = Math.max(0, 1_000 - remainingMs / 60_000);

  return roundTwoDecimals(urgencyTierBase - distancePenalty + expiryBonus);
}

function getUrgencyTierRank(remainingMs: number): 0 | 1 | 2 {
  if (remainingMs > 0 && remainingMs <= URGENT_WINDOW_MS) {
    return 0;
  }
  if (remainingMs > URGENT_WINDOW_MS) {
    return 1;
  }
  return 2;
}

/**
 * Immutable sort matching the PostGIS RPC order:
 * 1) Urgent (0 < remaining <= 2h) before standard active (> 2h), expired last
 * 2) Nearest distance_km ascending (null distances last)
 * 3) Earliest safe_until ascending
 */
export function sortListingsByUrgencyAndDistance<T extends PrioritizableListing>(
  listings: readonly T[],
  now: Date = new Date(),
): T[] {
  return [...listings].sort((a, b) => {
    const remainingA = computeRemainingMs(a.safe_until, now);
    const remainingB = computeRemainingMs(b.safe_until, now);

    const tierDiff = getUrgencyTierRank(remainingA) - getUrgencyTierRank(remainingB);
    if (tierDiff !== 0) {
      return tierDiff;
    }

    const distA =
      a.distance_km !== null && Number.isFinite(a.distance_km)
        ? a.distance_km
        : Number.POSITIVE_INFINITY;
    const distB =
      b.distance_km !== null && Number.isFinite(b.distance_km)
        ? b.distance_km
        : Number.POSITIVE_INFINITY;

    if (distA !== distB) {
      return distA - distB;
    }

    return remainingA - remainingB;
  });
}

export type ImpactMetricKind = "weight" | "portions" | "co2" | "count";

export function formatImpactMetric(value: number, kind: ImpactMetricKind): string {
  const safeValue = Number.isFinite(value) && value >= 0 ? value : 0;
  if (kind === "portions" || kind === "count") {
    return Math.round(safeValue).toLocaleString("en-US");
  }
  return safeValue.toLocaleString("en-US", {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
}

export interface RadiusCircleFeature {
  type: "Feature";
  properties: {
    radiusKm: number;
  };
  geometry: {
    type: "Polygon";
    coordinates: [number, number][][];
  };
}

/**
 * Generates an approximate geodesic polygon ring for visualizing a PostGIS radius in MapLibre GL.
 */
export function createRadiusCircleGeoJson(
  centerLng: number,
  centerLat: number,
  radiusKm: number,
  steps: number = 64,
): RadiusCircleFeature {
  const safeRadius = Math.max(0.5, Math.min(radiusKm, MAX_RADIUS_KM));
  const coords: [number, number][] = [];
  const latRad = toRadians(centerLat);
  const kmPerDegLat = 111.32;
  const kmPerDegLng = Math.max(0.001, 111.32 * Math.cos(latRad));

  for (let i = 0; i <= steps; i += 1) {
    const angle = (i / steps) * Math.PI * 2;
    const dx = Math.cos(angle) * safeRadius;
    const dy = Math.sin(angle) * safeRadius;
    const lng = centerLng + dx / kmPerDegLng;
    const lat = centerLat + dy / kmPerDegLat;
    coords.push([lng, lat]);
  }

  return {
    type: "Feature",
    properties: {
      radiusKm: safeRadius,
    },
    geometry: {
      type: "Polygon",
      coordinates: [coords],
    },
  };
}
