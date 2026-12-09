export const POD_GEOFENCE_RADIUS_METERS = 250;

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Great-circle Haversine distance in meters, rounded to 2 decimal places.
 */
export function haversineDistanceMeters(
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
    return Number.NaN;
  }

  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return roundTwoDecimals(EARTH_RADIUS_METERS * c);
}

export type PodGeofenceStatus = "verified" | "outside_radius" | "unverified";

export interface PodGeofenceEvaluation {
  status: PodGeofenceStatus;
  verified: boolean;
  distanceMeters: number | null;
  maxRadiusMeters: number;
}

/**
 * Evaluates whether a courier's Proof of Delivery GPS coordinates fall within
 * the geofence threshold (default <= 250 m) of the delivery target.
 */
export function evaluatePodGeofence(params: {
  courierLat: number | null | undefined;
  courierLng: number | null | undefined;
  targetLat: number | null | undefined;
  targetLng: number | null | undefined;
  maxRadiusMeters?: number;
}): PodGeofenceEvaluation {
  const maxRadiusMeters = params.maxRadiusMeters ?? POD_GEOFENCE_RADIUS_METERS;

  if (
    typeof params.courierLat !== "number" ||
    typeof params.courierLng !== "number" ||
    typeof params.targetLat !== "number" ||
    typeof params.targetLng !== "number" ||
    !Number.isFinite(params.courierLat) ||
    !Number.isFinite(params.courierLng) ||
    !Number.isFinite(params.targetLat) ||
    !Number.isFinite(params.targetLng)
  ) {
    return {
      status: "unverified",
      verified: false,
      distanceMeters: null,
      maxRadiusMeters,
    };
  }

  const distanceMeters = haversineDistanceMeters(
    params.courierLat,
    params.courierLng,
    params.targetLat,
    params.targetLng,
  );

  if (!Number.isFinite(distanceMeters)) {
    return {
      status: "unverified",
      verified: false,
      distanceMeters: null,
      maxRadiusMeters,
    };
  }

  const verified = distanceMeters <= maxRadiusMeters;
  return {
    status: verified ? "verified" : "outside_radius",
    verified,
    distanceMeters,
    maxRadiusMeters,
  };
}

export function formatPodDistance(distanceMeters: number | null | undefined): string {
  if (distanceMeters === null || distanceMeters === undefined || !Number.isFinite(distanceMeters)) {
    return "—";
  }
  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`;
  }
  return `${(distanceMeters / 1000).toFixed(2)} km`;
}
