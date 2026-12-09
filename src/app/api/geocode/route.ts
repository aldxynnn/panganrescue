import { NextResponse } from "next/server";
import {
  geocodeSearchQuerySchema,
  normalizeNominatimResponse,
  normalizeNominatimReverseResponse,
  normalizePhotonResponse,
  reverseGeocodeQuerySchema,
} from "@/lib/domain/geocoding";

export const dynamic = "force-dynamic";

const USER_AGENT = "PanganRescue/2.0 (https://panganrescue.vercel.app; civic-tech food rescue)";
const UPSTREAM_TIMEOUT_MS = 4500;

export async function GET(request: Request): Promise<NextResponse> {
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
        return NextResponse.json({ address: null, source: "nominatim" });
      }

      const json: unknown = await response.json();
      return NextResponse.json({
        address: normalizeNominatimReverseResponse(json),
        source: "nominatim",
      });
    } catch {
      return NextResponse.json({ address: null, source: "nominatim" });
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
        return NextResponse.json({ results, source: "photon" });
      }
    }
  } catch {
    // Fall through cleanly to Nominatim fallback.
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
      return NextResponse.json({
        results: normalizeNominatimResponse(json),
        source: "nominatim",
      });
    }
  } catch {
    // Non-fatal: user can still drag the map pin manually.
  }

  return NextResponse.json({ results: [], source: "nominatim" });
}
