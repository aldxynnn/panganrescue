import { NextResponse } from "next/server";
import {
  geocodeSearchQuerySchema,
  normalizeNominatimResponse,
  normalizeNominatimReverseResponse,
  normalizePhotonResponse,
  reverseGeocodeQuerySchema,
} from "@/lib/domain/geocoding";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const GEOCODE_RATE_LIMIT = {
  limit: 40,
  windowMs: 60_000,
} as const;

const USER_AGENT = "PanganRescue/2.0 (https://panganrescue.vercel.app; civic-tech food rescue)";
const UPSTREAM_TIMEOUT_MS = 4500;

export async function GET(request: Request): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(`geocode:ip:${clientIp}`, GEOCODE_RATE_LIMIT);

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/geocode",
      event: "rate_limit_exceeded",
      metadata: { retryAfterSec: rateLimit.retryAfterSec },
    });
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many geocoding requests. Please wait before retrying.",
        },
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSec) },
      },
    );
  }

  const rateHeaders = {
    "X-RateLimit-Limit": String(rateLimit.limit),
    "X-RateLimit-Remaining": String(rateLimit.remaining),
  };

  const { searchParams } = new URL(request.url);
  const rawLat = searchParams.get("lat");
  const rawLng = searchParams.get("lng");
  const rawQuery = searchParams.get("q");

  // Reverse geocoding when lat + lng are supplied
  if (rawLat !== null && rawLng !== null && !rawQuery) {
    const parsedReverse = reverseGeocodeQuerySchema.safeParse({
      lat: rawLat,
      lng: rawLng,
    });

    if (!parsedReverse.success) {
      return NextResponse.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Invalid reverse geocoding coordinates.",
            issues: parsedReverse.error.flatten().fieldErrors,
          },
        },
        { status: 400 },
      );
    }

    try {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("format", "json");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("lat", String(parsedReverse.data.lat));
      url.searchParams.set("lon", String(parsedReverse.data.lng));

      const response = await fetch(url.toString(), {
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "application/json",
          "Accept-Language": "id,en",
        },
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });

      if (!response.ok) {
        logger.warn({
          route: "/api/geocode",
          event: "nominatim_reverse_non_ok",
          metadata: { status: response.status },
        });
        return NextResponse.json({ address: null, source: "nominatim" }, { headers: rateHeaders });
      }

      const json: unknown = await response.json();
      return NextResponse.json(
        {
          address: normalizeNominatimReverseResponse(json),
          source: "nominatim",
        },
        { headers: rateHeaders },
      );
    } catch (error) {
      logger.warn({
        route: "/api/geocode",
        event: "nominatim_reverse_failed",
        error,
      });
      return NextResponse.json({ address: null, source: "nominatim" }, { headers: rateHeaders });
    }
  }

  // Forward autocomplete geocoding (Photon primary -> Nominatim fallback)
  const parsed = geocodeSearchQuerySchema.safeParse({
    q: rawQuery ?? "",
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Provide at least 3 characters to search for an address.",
          issues: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const { q, limit } = parsed.data;

  // 1) Try Photon (fast OSM autocomplete biased toward Java/Jabodetabek corridor)
  try {
    const photonUrl = new URL("https://photon.komoot.io/api/");
    photonUrl.searchParams.set("q", q);
    photonUrl.searchParams.set("limit", String(limit));
    photonUrl.searchParams.set("lat", "-6.2088");
    photonUrl.searchParams.set("lon", "106.8456");

    const response = await fetch(photonUrl.toString(), {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (response.ok) {
      const json: unknown = await response.json();
      const results = normalizePhotonResponse(json);
      if (results.length > 0) {
        return NextResponse.json({ results, source: "photon" }, { headers: rateHeaders });
      }
    }
  } catch (error) {
    logger.warn({
      route: "/api/geocode",
      event: "photon_search_fallback",
      error,
    });
  }

  // 2) Fallback to Nominatim restricted to Indonesia
  try {
    const nominatimUrl = new URL("https://nominatim.openstreetmap.org/search");
    nominatimUrl.searchParams.set("format", "json");
    nominatimUrl.searchParams.set("addressdetails", "1");
    nominatimUrl.searchParams.set("countrycodes", "id");
    nominatimUrl.searchParams.set("limit", String(limit));
    nominatimUrl.searchParams.set("q", q);

    const response = await fetch(nominatimUrl.toString(), {
      headers: {
        "User-Agent": USER_AGENT,
        Accept: "application/json",
        "Accept-Language": "id,en",
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (response.ok) {
      const json: unknown = await response.json();
      return NextResponse.json(
        {
          results: normalizeNominatimResponse(json),
          source: "nominatim",
        },
        { headers: rateHeaders },
      );
    }
  } catch (error) {
    logger.warn({
      route: "/api/geocode",
      event: "nominatim_search_failed",
      error,
    });
  }

  return NextResponse.json({ results: [], source: "nominatim" }, { headers: rateHeaders });
}
