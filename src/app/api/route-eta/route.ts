import { NextResponse } from "next/server";
import type { GeoCoordinate } from "@/lib/domain/matching";
import {
  buildHaversineRouteEta,
  buildRouteCacheKey,
  parseOsrmRouteResponse,
  routeEtaQuerySchema,
  type RouteEtaResult,
} from "@/lib/domain/route-eta";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const ROUTE_ETA_RATE_LIMIT = {
  limit: 60,
  windowMs: 60_000,
} as const;

const ROUTE_CACHE_TTL_MS = 120_000;
const ROUTE_CACHE_MAX_ENTRIES = 250;
const OSRM_TIMEOUT_MS = 4000;
const USER_AGENT = "PanganRescue/2.0 (https://panganrescue.vercel.app; civic-tech food rescue)";

interface CachedRouteEntry {
  route: RouteEtaResult;
  expiresAt: number;
}

const routeCache = new Map<string, CachedRouteEntry>();

export function resetRouteEtaCache(): void {
  routeCache.clear();
}

function getCachedRoute(key: string, now: number): RouteEtaResult | null {
  const entry = routeCache.get(key);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= now) {
    routeCache.delete(key);
    return null;
  }
  return entry.route;
}

function setCachedRoute(key: string, route: RouteEtaResult, now: number): void {
  if (routeCache.size >= ROUTE_CACHE_MAX_ENTRIES) {
    for (const [entryKey, entry] of routeCache.entries()) {
      if (entry.expiresAt <= now || routeCache.size >= ROUTE_CACHE_MAX_ENTRIES) {
        routeCache.delete(entryKey);
        if (routeCache.size < ROUTE_CACHE_MAX_ENTRIES) {
          break;
        }
      }
    }
  }
  routeCache.set(key, {
    route,
    expiresAt: now + ROUTE_CACHE_TTL_MS,
  });
}

export async function resolveRouteEta(
  origin: GeoCoordinate,
  destination: GeoCoordinate,
  options: {
    fetchImpl?: typeof fetch;
    now?: number;
    skipCache?: boolean;
  } = {},
): Promise<{ route: RouteEtaResult; cached: boolean }> {
  const now = options.now ?? Date.now();
  const cacheKey = buildRouteCacheKey(origin, destination);

  if (!options.skipCache) {
    const cached = getCachedRoute(cacheKey, now);
    if (cached) {
      return { route: cached, cached: true };
    }
  }

  const fetchFn = options.fetchImpl ?? fetch;
  const osrmUrl = `https://router.project-osrm.org/route/v1/driving/${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}?overview=full&geometries=geojson`;

  try {
    const response = await fetchFn(osrmUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(OSRM_TIMEOUT_MS),
    });

    if (response.ok) {
      const json: unknown = await response.json();
      const parsed = parseOsrmRouteResponse(json);
      if (parsed) {
        setCachedRoute(cacheKey, parsed, now);
        return { route: parsed, cached: false };
      }
    }
  } catch (error) {
    logger.warn({
      route: "/api/route-eta",
      event: "osrm_fallback_haversine",
      error,
    });
  }

  const fallback = buildHaversineRouteEta(origin, destination);
  setCachedRoute(cacheKey, fallback, now);
  return { route: fallback, cached: false };
}

export async function GET(request: Request): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(`route-eta:ip:${clientIp}`, ROUTE_ETA_RATE_LIMIT);

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/route-eta",
      event: "rate_limit_exceeded",
      metadata: { retryAfterSec: rateLimit.retryAfterSec },
    });
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many route ETA requests. Please wait before retrying.",
        },
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSec) },
      },
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = routeEtaQuerySchema.safeParse({
    originLat: searchParams.get("originLat"),
    originLng: searchParams.get("originLng"),
    destLat: searchParams.get("destLat"),
    destLng: searchParams.get("destLng"),
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid origin or destination coordinates.",
          issues: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const { originLat, originLng, destLat, destLng } = parsed.data;
  const { route, cached } = await resolveRouteEta(
    { latitude: originLat, longitude: originLng },
    { latitude: destLat, longitude: destLng },
  );

  return NextResponse.json(
    {
      route,
      cached,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=60, stale-while-revalidate=60",
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    },
  );
}
