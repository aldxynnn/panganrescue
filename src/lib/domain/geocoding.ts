import { z } from "@/lib/zod";

export interface GeocodingSuggestion {
  id: string;
  label: string;
  secondaryLabel: string;
  latitude: number;
  longitude: number;
  source: "photon" | "nominatim";
}

export const geocodeSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(3, "Enter at least 3 characters to search.")
    .max(160, "Search query is too long."),
  limit: z.coerce.number().int().min(1).max(8).default(5),
});

export const reverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().finite().min(-90).max(90),
  lng: z.coerce.number().finite().min(-180).max(180),
});

interface PhotonFeature {
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
  properties?: {
    osm_id?: number | string;
    name?: string;
    street?: string;
    housenumber?: string;
    district?: string;
    locality?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

interface NominatimItem {
  place_id?: number | string;
  display_name?: string;
  lat?: string | number;
  lon?: string | number;
  address?: {
    road?: string;
    house_number?: string;
    suburb?: string;
    village?: string;
    city?: string;
    town?: string;
    county?: string;
    state?: string;
  };
}

function compactUniqueParts(parts: readonly (string | undefined | null)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of parts) {
    const clean = part?.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

export function normalizePhotonResponse(raw: unknown): GeocodingSuggestion[] {
  if (!raw || typeof raw !== "object") {
    return [];
  }
  const features = (raw as { features?: unknown }).features;
  if (!Array.isArray(features)) {
    return [];
  }

  const results: GeocodingSuggestion[] = [];
  for (let idx = 0; idx < features.length; idx += 1) {
    const feature = features[idx] as PhotonFeature | null | undefined;
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) {
      continue;
    }
    const lng = Number(coords[0]);
    const lat = Number(coords[1]);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }

    const props = feature?.properties ?? {};
    const streetWithNo =
      props.street && props.housenumber ? `${props.street} No. ${props.housenumber}` : props.street;

    const primaryParts = compactUniqueParts([
      props.name,
      streetWithNo,
      props.district ?? props.locality,
      props.city ?? props.county,
    ]);
    const secondaryParts = compactUniqueParts([
      props.district ?? props.locality,
      props.city ?? props.county,
      props.state,
    ]);

    const label = primaryParts.join(", ");
    if (label.length < 3) {
      continue;
    }

    results.push({
      id: `photon-${String(props.osm_id ?? idx)}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      label,
      secondaryLabel: secondaryParts.join(", "),
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      source: "photon",
    });
  }

  return results;
}

export function normalizeNominatimResponse(raw: unknown): GeocodingSuggestion[] {
  if (!Array.isArray(raw)) {
    return [];
  }

  const results: GeocodingSuggestion[] = [];
  for (let idx = 0; idx < raw.length; idx += 1) {
    const item = raw[idx] as NominatimItem | null | undefined;
    const lat = Number(item?.lat);
    const lng = Number(item?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      continue;
    }

    const addr = item?.address;
    const roadWithNo =
      addr?.road && addr?.house_number ? `${addr.road} No. ${addr.house_number}` : addr?.road;
    const conciseParts = compactUniqueParts([
      roadWithNo,
      addr?.suburb ?? addr?.village,
      addr?.city ?? addr?.town ?? addr?.county,
      addr?.state,
    ]);

    const label =
      conciseParts.length >= 2
        ? conciseParts.join(", ")
        : (item?.display_name?.split(",").slice(0, 4).join(",").trim() ?? "");

    if (label.length < 3) {
      continue;
    }

    const secondaryParts = compactUniqueParts([
      addr?.city ?? addr?.town ?? addr?.county,
      addr?.state,
    ]);

    results.push({
      id: `nominatim-${String(item?.place_id ?? idx)}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
      label,
      secondaryLabel: secondaryParts.join(", "),
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      source: "nominatim",
    });
  }

  return results;
}

export function normalizeNominatimReverseResponse(raw: unknown): string | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const item = raw as NominatimItem;
  const addr = item.address;
  const roadWithNo =
    addr?.road && addr?.house_number ? `${addr.road} No. ${addr.house_number}` : addr?.road;
  const conciseParts = compactUniqueParts([
    roadWithNo,
    addr?.suburb ?? addr?.village,
    addr?.city ?? addr?.town ?? addr?.county,
    addr?.state,
  ]);
  if (conciseParts.length >= 2) {
    return conciseParts.join(", ");
  }
  const display = item.display_name?.split(",").slice(0, 4).join(",").trim();
  return display && display.length >= 5 ? display : null;
}
