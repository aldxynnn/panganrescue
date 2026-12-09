import { describe, expect, it } from "vitest";
import { buildDemoPublicImpactSummary } from "@/lib/domain/demo-data";
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  RADIUS_OPTIONS_KM,
  computeRescuePriorityScore,
  createRadiusCircleGeoJson,
  formatDistanceKm,
  formatImpactMetric,
  haversineDistanceKm,
  sortListingsByUrgencyAndDistance,
} from "@/lib/domain/matching";
import { toggleOrganizationVerificationSchema } from "@/lib/validators/admin";
import { nearbyListingsQuerySchema } from "@/lib/validators/matching";

describe("geospatial matching Zod validators", () => {
  it("applies default Jakarta coordinates and active default radius option when omitted", () => {
    const parsed = nearbyListingsQuerySchema.safeParse({});
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.lat).toBe(DEFAULT_SEARCH_COORDINATES.latitude);
      expect(parsed.data.lng).toBe(DEFAULT_SEARCH_COORDINATES.longitude);
      expect(parsed.data.radiusKm).toBe(DEFAULT_RADIUS_KM);
      expect(RADIUS_OPTIONS_KM).toContain(DEFAULT_RADIUS_KM);
    }
  });

  it("coerces string query parameters and validates storage/food enums", () => {
    const parsed = nearbyListingsQuerySchema.safeParse({
      lat: "-6.9178",
      lng: "107.6094",
      radiusKm: "25",
      storageType: "chilled",
      foodCategory: "prepared_meal",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.lat).toBe(-6.9178);
      expect(parsed.data.lng).toBe(107.6094);
      expect(parsed.data.radiusKm).toBe(25);
      expect(parsed.data.storageType).toBe("chilled");
      expect(parsed.data.foodCategory).toBe("prepared_meal");
    }
  });

  it("rejects out-of-range coordinates, invalid radius, and unsupported enums", () => {
    expect(nearbyListingsQuerySchema.safeParse({ lat: 95, lng: 106.8 }).success).toBe(false);
    expect(nearbyListingsQuerySchema.safeParse({ lat: -6.2, lng: 185 }).success).toBe(false);
    expect(nearbyListingsQuerySchema.safeParse({ radiusKm: 0.2 }).success).toBe(false);
    expect(nearbyListingsQuerySchema.safeParse({ radiusKm: 250 }).success).toBe(false);
    expect(nearbyListingsQuerySchema.safeParse({ storageType: "subzero" }).success).toBe(false);
    expect(nearbyListingsQuerySchema.safeParse({ foodCategory: "unknown" }).success).toBe(false);
  });
});

describe("distance calculation, formatting & urgency-first sorting", () => {
  it("computes realistic Haversine distance between Menteng and Senopati", () => {
    const dist = haversineDistanceKm(-6.1823, 106.8342, -6.2325, 106.8109);
    expect(dist).toBeGreaterThan(5);
    expect(dist).toBeLessThan(7);
  });

  it("formats distances deterministically for tabular telemetry badges", () => {
    expect(formatDistanceKm(null)).toBe("—");
    expect(formatDistanceKm(undefined)).toBe("—");
    expect(formatDistanceKm(-1)).toBe("—");
    expect(formatDistanceKm(0.05)).toBe("< 100 m");
    expect(formatDistanceKm(0.65)).toBe("650 m");
    expect(formatDistanceKm(3.46)).toBe("3.5 km");
  });

  it("prioritizes urgent <= 2h listings ahead of closer > 2h listings and puts expired last", () => {
    const now = new Date("2026-12-04T12:00:00.000Z");

    const listings = [
      {
        id: "fresh-very-close",
        safe_until: new Date(now.getTime() + 4 * 3600_000).toISOString(),
        distance_km: 0.4,
      },
      {
        id: "expired-closest",
        safe_until: new Date(now.getTime() - 15 * 60_000).toISOString(),
        distance_km: 0.1,
      },
      {
        id: "urgent-farther",
        safe_until: new Date(now.getTime() + 90 * 60_000).toISOString(),
        distance_km: 8.5,
      },
      {
        id: "urgent-closer",
        safe_until: new Date(now.getTime() + 100 * 60_000).toISOString(),
        distance_km: 2.1,
      },
      {
        id: "fresh-medium",
        safe_until: new Date(now.getTime() + 3 * 3600_000).toISOString(),
        distance_km: 5.0,
      },
    ] as const;

    const sorted = sortListingsByUrgencyAndDistance(listings, now);
    expect(sorted.map((item) => item.id)).toEqual([
      "urgent-closer",
      "urgent-farther",
      "fresh-very-close",
      "fresh-medium",
      "expired-closest",
    ]);

    // Verify original array was not mutated
    expect(listings[0].id).toBe("fresh-very-close");

    // Priority scores strictly preserve tier ordering
    expect(computeRescuePriorityScore(listings[3], now)).toBeGreaterThan(
      computeRescuePriorityScore(listings[0], now),
    );
    expect(computeRescuePriorityScore(listings[1], now)).toBeLessThan(0);
  });

  it("generates a closed GeoJSON Polygon ring for MapLibre radius overlays", () => {
    const geojson = createRadiusCircleGeoJson(106.8229, -6.1944, 10, 32);
    expect(geojson.geometry.type).toBe("Polygon");
    const ring = geojson.geometry.coordinates[0]!;
    expect(ring).toHaveLength(33);
    expect(ring[0]).toEqual(ring[ring.length - 1]);
  });
});

describe("public impact formatting, demo summary & admin verification validator", () => {
  it("formats impact KPI metrics with clean precision", () => {
    expect(formatImpactMetric(14820, "portions")).toBe("14,820");
    expect(formatImpactMetric(995, "weight")).toBe("995.0");
    expect(formatImpactMetric(2573.68, "co2")).toBe("2,573.7");
    expect(formatImpactMetric(-10, "count")).toBe("0");
  });

  it("builds a consistent 14-day demo impact summary with zero PII fields", () => {
    const now = new Date("2026-12-04T12:00:00.000Z");
    const summary = buildDemoPublicImpactSummary(now);

    expect(summary.daily_trend).toHaveLength(14);
    expect(summary.daily_trend[13]?.date).toBe("2026-12-04");
    expect(summary.totals.total_rescues).toBeGreaterThan(0);
    expect(summary.totals.total_portions).toBeGreaterThan(0);
    expect(summary.recent_rescues.length).toBeLessThanOrEqual(8);

    const hasStreetOutreach = summary.recent_rescues.some(
      (item) => item.organization_type === "street_outreach",
    );
    expect(hasStreetOutreach).toBe(true);

    for (const rescue of summary.recent_rescues) {
      expect("phone" in rescue).toBe(false);
      expect("email" in rescue).toBe(false);
    }
  });

  it("validates admin organization verification payloads", () => {
    expect(
      toggleOrganizationVerificationSchema.safeParse({
        profileId: "11111111-1111-4111-8111-111111111101",
        verified: true,
      }).success,
    ).toBe(true);

    expect(
      toggleOrganizationVerificationSchema.safeParse({
        profileId: "invalid-uuid",
        verified: "true",
      }).success,
    ).toBe(false);
  });
});
