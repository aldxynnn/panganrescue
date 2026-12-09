import { z } from "zod";
import { haversineDistanceKm, type GeoCoordinate } from "@/lib/domain/matching";

export const CITY_AVERAGE_SPEED_KMH = 24;

export const routeEtaQuerySchema = z.object({
  originLat: z.coerce
    .number({ invalid_type_error: "Origin latitude must be a finite number." })
    .finite()
    .min(-90, "Origin latitude must be between -90 and 90.")
    .max(90, "Origin latitude must be between -90 and 90."),
  originLng: z.coerce
    .number({ invalid_type_error: "Origin longitude must be a finite number." })
    .finite()
    .min(-180, "Origin longitude must be between -180 and 180.")
    .max(180, "Origin longitude must be between -180 and 180."),
  destLat: z.coerce
    .number({ invalid_type_error: "Destination latitude must be a finite number." })
    .finite()
    .min(-90, "Destination latitude must be between -90 and 90.")
    .max(90, "Destination latitude must be between -90 and 90."),
  destLng: z.coerce
    .number({ invalid_type_error: "Destination longitude must be a finite number." })
    .finite()
    .min(-180, "Destination longitude must be between -180 and 180.")
    .max(180, "Destination longitude must be between -180 and 180."),
});

export type RouteEtaQueryInput = z.infer<typeof routeEtaQuerySchema>;

export type RouteEtaSource = "osrm" | "haversine_fallback";

export interface RouteEtaResult {
  distanceKm: number;
  durationMinutes: number;
  coordinates: [number, number][];
  source: RouteEtaSource;
}

const osrmCoordinatePairSchema = z.tuple([z.number().finite(), z.number().finite()]);

const osrmRouteSchema = z.object({
  distance: z.number().finite().nonnegative(),
  duration: z.number().finite().nonnegative(),
  geometry: z.object({
    type: z.literal("LineString"),
    coordinates: z.array(osrmCoordinatePairSchema).min(2),
  }),
});

const osrmResponseSchema = z.object({
  code: z.string(),
  routes: z.array(osrmRouteSchema).min(1),
});

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Deterministic fallback calculating great-circle Haversine distance and ETA
 * at 24 km/h urban courier speed when OSRM is unavailable or times out.
 */
export function buildHaversineRouteEta(
  origin: GeoCoordinate,
  destination: GeoCoordinate,
): RouteEtaResult {
  const distanceKm = haversineDistanceKm(
    origin.latitude,
    origin.longitude,
    destination.latitude,
    destination.longitude,
  );

  const durationMinutes =
    distanceKm <= 0 ? 0 : Math.max(1, Math.round((distanceKm / CITY_AVERAGE_SPEED_KMH) * 60));

  return {
    distanceKm,
    durationMinutes,
    coordinates: [
      [origin.longitude, origin.latitude],
      [destination.longitude, destination.latitude],
    ],
    source: "haversine_fallback",
  };
}

/**
 * Parses and validates an OSRM GeoJSON route payload safely via Zod.
 */
export function parseOsrmRouteResponse(raw: unknown): RouteEtaResult | null {
  const parsed = osrmResponseSchema.safeParse(raw);
  if (!parsed.success || parsed.data.code.toLowerCase() !== "ok") {
    return null;
  }

  const firstRoute = parsed.data.routes[0];
  if (!firstRoute) {
    return null;
  }

  const distanceKm = roundTwoDecimals(firstRoute.distance / 1000);
  const durationMinutes =
    distanceKm <= 0 && firstRoute.duration <= 0
      ? 0
      : Math.max(1, Math.round(firstRoute.duration / 60));

  return {
    distanceKm,
    durationMinutes,
    coordinates: firstRoute.geometry.coordinates.map(([lng, lat]) => [lng, lat]),
    source: "osrm",
  };
}

export function buildRouteCacheKey(origin: GeoCoordinate, destination: GeoCoordinate): string {
  return [
    origin.latitude.toFixed(4),
    origin.longitude.toFixed(4),
    destination.latitude.toFixed(4),
    destination.longitude.toFixed(4),
  ].join("|");
}
