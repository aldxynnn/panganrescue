import { describe, expect, it } from "vitest";
import {
  geocodeSearchQuerySchema,
  normalizeNominatimResponse,
  normalizeNominatimReverseResponse,
  normalizePhotonResponse,
  reverseGeocodeQuerySchema,
} from "@/lib/domain/geocoding";
import { buildDuplicateListingPrefill } from "@/lib/domain/listing-prefill";
import {
  CARTO_POSITRON_RASTER_STYLE,
  MAP_CLUSTER_CONFIG,
  buildListingsGeoJson,
  getClusterExpansionTargetZoom,
  getNextStyleTier,
  getStyleForTier,
} from "@/lib/domain/map-clustering";
import { getDemoNearbySurplusListings } from "@/services/matching";

describe("MapLibre native clustering & style fallback helpers", () => {
  it("converts nearby listings into typed GeoJSON points with portion labels and selection flags", () => {
    const now = new Date("2026-12-09T10:00:00.000Z");
    const listings = getDemoNearbySurplusListings(
      { lat: -6.1944, lng: 106.8229, radiusKm: 200 },
      now,
    );
    const selectedId = listings[0]?.id ?? null;
    const geojson = buildListingsGeoJson(listings, selectedId);

    expect(geojson.type).toBe("FeatureCollection");
    expect(geojson.features.length).toBe(listings.length);
    expect(MAP_CLUSTER_CONFIG.cluster).toBe(true);
    expect(MAP_CLUSTER_CONFIG.clusterMaxZoom).toBeGreaterThanOrEqual(12);
    expect(MAP_CLUSTER_CONFIG.clusterRadius).toBeGreaterThanOrEqual(40);

    const firstFeature = geojson.features[0]!;
    expect(firstFeature.properties.is_selected).toBe(1);
    expect(firstFeature.properties.portions_label).toBe(`${listings[0]!.quantity_portions}p`);
    expect(firstFeature.geometry.coordinates).toEqual([
      listings[0]!.longitude,
      listings[0]!.latitude,
    ]);
  });

  it("cascades cleanly through OpenFreeMap vector -> CARTO vector -> CARTO raster -> null", () => {
    expect(getNextStyleTier(0)).toBe(1);
    expect(getNextStyleTier(1)).toBe(2);
    expect(getNextStyleTier(2)).toBeNull();
    expect(typeof getStyleForTier(0)).toBe("string");
    expect(typeof getStyleForTier(1)).toBe("string");
    expect(getStyleForTier(2)).toBe(CARTO_POSITRON_RASTER_STYLE);
    expect(typeof CARTO_POSITRON_RASTER_STYLE.glyphs).toBe("string");
  });

  it("bounds cluster expansion zoom smoothly", () => {
    expect(getClusterExpansionTargetZoom(13, 10.5)).toBe(13.5);
    expect(getClusterExpansionTargetZoom(11, 12)).toBe(13.5);
    expect(getClusterExpansionTargetZoom(19, 15, 16.5)).toBe(16.5);
  });
});

describe("Geocoding normalization and query validation", () => {
  it("validates forward and reverse geocoding query schemas", () => {
    expect(geocodeSearchQuerySchema.safeParse({ q: "Jl. Braga Bandung" }).success).toBe(true);
    expect(geocodeSearchQuerySchema.safeParse({ q: "ab" }).success).toBe(false);
    expect(reverseGeocodeQuerySchema.safeParse({ lat: "-6.9178", lng: "107.6094" }).success).toBe(
      true,
    );
    expect(reverseGeocodeQuerySchema.safeParse({ lat: "120", lng: "107.6" }).success).toBe(false);
  });

  it("normalizes Photon and Nominatim geocoding responses cleanly", () => {
    const photon = normalizePhotonResponse({
      features: [
        {
          geometry: { type: "Point", coordinates: [107.6094, -6.9178] },
          properties: {
            osm_id: 12345,
            name: "Jalan Braga",
            district: "Sumur Bandung",
            city: "Bandung",
            state: "Jawa Barat",
          },
        },
      ],
    });
    expect(photon).toHaveLength(1);
    expect(photon[0]?.latitude).toBe(-6.9178);
    expect(photon[0]?.longitude).toBe(107.6094);
    expect(photon[0]?.label).toContain("Jalan Braga");

    const nominatim = normalizeNominatimResponse([
      {
        place_id: 99,
        lat: "-6.1823",
        lon: "106.8342",
        address: {
          road: "Jl. Menteng Raya",
          suburb: "Menteng",
          city: "Jakarta Pusat",
          state: "DKI Jakarta",
        },
      },
    ]);
    expect(nominatim).toHaveLength(1);
    expect(nominatim[0]?.label).toContain("Jl. Menteng Raya");

    const reversed = normalizeNominatimReverseResponse({
      address: {
        road: "Jl. Senopati",
        house_number: "68",
        suburb: "Kebayoran Baru",
        city: "Jakarta Selatan",
      },
    });
    expect(reversed).toBe("Jl. Senopati No. 68, Kebayoran Baru, Jakarta Selatan");
  });
});

describe("Duplicate listing prefill builder", () => {
  it("copies previous listing details, strips untrusted URLs, and assigns a fresh future safeUntil", () => {
    const now = new Date("2026-12-09T12:00:00.000Z");
    const prefill = buildDuplicateListingPrefill(
      {
        title: "Nasi Box Banquet Menteng",
        food_category: "prepared_meal",
        storage_type: "chilled",
        quantity_portions: 85,
        weight_kg: 34,
        pickup_address: "Loading Dock B, Hotel Aryaduta Menteng",
        latitude: -6.1823,
        longitude: 106.8342,
        image_url: "https://evil.example.com/phish.jpg",
        safety_notes: "Simpan suhu 4C.",
      },
      now,
    );

    expect(prefill.title).toBe("Nasi Box Banquet Menteng");
    expect(prefill.quantityPortions).toBe(85);
    expect(prefill.latitude).toBe(-6.1823);
    expect(prefill.longitude).toBe(106.8342);
    expect(prefill.imageUrl).toBe("");
    expect(Date.parse(prefill.safeUntil)).toBeGreaterThan(now.getTime());
  });
});
