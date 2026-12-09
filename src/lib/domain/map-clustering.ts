import type { StyleSpecification } from "maplibre-gl";
import type { NearbySurplusListing } from "@/services/matching";
import type { VisualUrgency } from "@/types/database";

export type MapStyleTier = 0 | 1 | 2;

export const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const CARTO_POSITRON_VECTOR_STYLE =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";

export const CARTO_POSITRON_RASTER_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    "carto-positron": {
      type: "raster",
      tiles: [
        "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
        "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
        "https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}@2x.png",
      ],
      tileSize: 256,
      attribution: "&copy; OpenStreetMap contributors &copy; CARTO",
    },
  },
  layers: [
    {
      id: "carto-positron-layer",
      type: "raster",
      source: "carto-positron",
      minzoom: 0,
      maxzoom: 20,
    },
  ],
};

export const MAP_CLUSTER_CONFIG = {
  cluster: true,
  clusterMaxZoom: 14,
  clusterRadius: 52,
} as const;

export const URGENCY_HEX: Readonly<Record<VisualUrgency, string>> = {
  ok: "#15803D",
  urgent: "#D97706",
  critical: "#DC2626",
  expired: "#6B7280",
};

export const URGENCY_RANK: Readonly<Record<VisualUrgency, number>> = {
  expired: 0,
  ok: 1,
  urgent: 2,
  critical: 3,
};

export interface ListingMarkerFeatureProperties {
  id: string;
  title: string;
  quantity_portions: number;
  portions_label: string;
  weight_kg: number;
  visual_urgency: VisualUrgency;
  urgency_color: string;
  urgency_rank: number;
  is_selected: 0 | 1;
}

export type ListingGeoJsonCollection = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  ListingMarkerFeatureProperties
>;

/**
 * Converts nearby surplus listings into a typed GeoJSON FeatureCollection for
 * native MapLibre GL marker clustering (`cluster: true`, `clusterMaxZoom`, `clusterRadius`).
 */
export function buildListingsGeoJson(
  listings: readonly NearbySurplusListing[],
  selectedListingId: string | null,
): ListingGeoJsonCollection {
  const features: GeoJSON.Feature<GeoJSON.Point, ListingMarkerFeatureProperties>[] = [];

  for (const listing of listings) {
    if (
      listing.latitude === null ||
      listing.longitude === null ||
      !Number.isFinite(listing.latitude) ||
      !Number.isFinite(listing.longitude)
    ) {
      continue;
    }

    features.push({
      type: "Feature",
      geometry: {
        type: "Point",
        coordinates: [listing.longitude, listing.latitude],
      },
      properties: {
        id: listing.id,
        title: listing.title,
        quantity_portions: listing.quantity_portions,
        portions_label: `${listing.quantity_portions}p`,
        weight_kg: listing.weight_kg,
        visual_urgency: listing.visual_urgency,
        urgency_color: URGENCY_HEX[listing.visual_urgency],
        urgency_rank: URGENCY_RANK[listing.visual_urgency],
        is_selected: listing.id === selectedListingId ? 1 : 0,
      },
    });
  }

  return {
    type: "FeatureCollection",
    features,
  };
}

/**
 * Returns the next MapLibre style tier when the current style fails or stalls:
 * 0 (OpenFreeMap Vector) -> 1 (CARTO Positron Vector) -> 2 (CARTO Positron Raster) -> null.
 */
export function getNextStyleTier(currentTier: MapStyleTier): MapStyleTier | null {
  if (currentTier === 0) return 1;
  if (currentTier === 1) return 2;
  return null;
}

export function getStyleForTier(tier: MapStyleTier): string | StyleSpecification {
  if (tier === 0) return OPENFREEMAP_POSITRON_STYLE;
  if (tier === 1) return CARTO_POSITRON_VECTOR_STYLE;
  return CARTO_POSITRON_RASTER_STYLE;
}

/**
 * Calculates a smooth, bounded zoom target when clicking a clustered point to expand it.
 */
export function getClusterExpansionTargetZoom(
  expansionZoom: number,
  currentZoom: number,
  maxZoom = 16.5,
): number {
  const safeExpansion = Number.isFinite(expansionZoom) ? expansionZoom : currentZoom + 2;
  const safeCurrent = Number.isFinite(currentZoom) ? currentZoom : 11;
  return Math.min(Math.max(safeExpansion + 0.5, safeCurrent + 1.5), maxZoom);
}
