import { beforeEach, describe, expect, it } from "vitest";
import { GET, resetRouteEtaCache, resolveRouteEta } from "@/app/api/route-eta/route";
import {
  buildHaversineRouteEta,
  CITY_AVERAGE_SPEED_KMH,
  parseOsrmRouteResponse,
  routeEtaQuerySchema,
} from "@/lib/domain/route-eta";
import { resetRateLimitBuckets } from "@/lib/security/rate-limit";

const MENTENG = { latitude: -6.1823, longitude: 106.8342 };
const DUKUH_ATAS = { latitude: -6.2022, longitude: 106.8229 };

describe("Courier Route & ETA validation and OSRM/Haversine calculations", () => {
  beforeEach(() => {
    resetRouteEtaCache();
    resetRateLimitBuckets();
  });

  it("validates origin and destination coordinates strictly with Zod", () => {
    expect(
      routeEtaQuerySchema.safeParse({
        originLat: "-6.1823",
        originLng: "106.8342",
        destLat: "-6.2022",
        destLng: "106.8229",
      }).success,
    ).toBe(true);

    expect(
      routeEtaQuerySchema.safeParse({
        originLat: "95",
        originLng: "106.8342",
        destLat: "-6.2022",
        destLng: "106.8229",
      }).success,
    ).toBe(false);

    expect(
      routeEtaQuerySchema.safeParse({
        originLat: "not-a-number",
        originLng: "106.8342",
        destLat: "-6.2022",
        destLng: "106.8229",
      }).success,
    ).toBe(false);
  });

  it("computes deterministic Haversine fallback ETA at 24 km/h urban speed", () => {
    expect(CITY_AVERAGE_SPEED_KMH).toBe(24);
    const route = buildHaversineRouteEta(MENTENG, DUKUH_ATAS);

    expect(route.source).toBe("haversine_fallback");
    expect(route.distanceKm).toBeGreaterThan(2);
    expect(route.distanceKm).toBeLessThan(3);
    expect(route.durationMinutes).toBe(Math.max(1, Math.round((route.distanceKm / 24) * 60)));
    expect(route.coordinates).toEqual([
      [MENTENG.longitude, MENTENG.latitude],
      [DUKUH_ATAS.longitude, DUKUH_ATAS.latitude],
    ]);

    const samePoint = buildHaversineRouteEta(MENTENG, MENTENG);
    expect(samePoint.distanceKm).toBe(0);
    expect(samePoint.durationMinutes).toBe(0);
  });

  it("parses valid OSRM GeoJSON route payloads and rejects malformed responses", () => {
    const parsed = parseOsrmRouteResponse({
      code: "Ok",
      routes: [
        {
          distance: 3450,
          duration: 620,
          geometry: {
            type: "LineString",
            coordinates: [
              [106.8342, -6.1823],
              [106.828, -6.192],
              [106.8229, -6.2022],
            ],
          },
        },
      ],
    });

    expect(parsed).toEqual({
      distanceKm: 3.45,
      durationMinutes: 10,
      coordinates: [
        [106.8342, -6.1823],
        [106.828, -6.192],
        [106.8229, -6.2022],
      ],
      source: "osrm",
    });

    expect(parseOsrmRouteResponse({ code: "NoRoute", routes: [] })).toBeNull();
  });

  it("returns OSRM result with short-TTL caching and falls back cleanly on OSRM timeout/error", async () => {
    let callCount = 0;
    const okFetch: typeof fetch = async () => {
      callCount += 1;
      return new Response(
        JSON.stringify({
          code: "Ok",
          routes: [
            {
              distance: 4800,
              duration: 720,
              geometry: {
                type: "LineString",
                coordinates: [
                  [MENTENG.longitude, MENTENG.latitude],
                  [DUKUH_ATAS.longitude, DUKUH_ATAS.latitude],
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    };

    const first = await resolveRouteEta(MENTENG, DUKUH_ATAS, { fetchImpl: okFetch, now: 1000 });
    expect(first.cached).toBe(false);
    expect(first.route.source).toBe("osrm");
    expect(first.route.distanceKm).toBe(4.8);
    expect(first.route.durationMinutes).toBe(12);

    const second = await resolveRouteEta(MENTENG, DUKUH_ATAS, { fetchImpl: okFetch, now: 5000 });
    expect(second.cached).toBe(true);
    expect(callCount).toBe(1);

    // Timeout / network failure falls back deterministically to Haversine
    resetRouteEtaCache();
    const failingFetch: typeof fetch = async () => {
      throw new Error("Network timeout");
    };
    const fallback = await resolveRouteEta(MENTENG, DUKUH_ATAS, {
      fetchImpl: failingFetch,
      now: 1000,
    });
    expect(fallback.route.source).toBe("haversine_fallback");
    expect(fallback.route.distanceKm).toBeGreaterThan(2);
    expect(fallback.route.durationMinutes).toBeGreaterThanOrEqual(5);
  });

  it("returns HTTP 400 for invalid query parameters on GET /api/route-eta", async () => {
    const req = new Request("http://localhost:3000/api/route-eta?originLat=bad&originLng=106");
    const res = await GET(req);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: { code?: string } };
    expect(body.error?.code).toBe("VALIDATION_ERROR");
  });
});
