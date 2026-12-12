"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Clock, Crosshair, Loader2, MapPin, Route } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker, Popup } from "maplibre-gl";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import {
  MAP_CLUSTER_CONFIG,
  URGENCY_HEX,
  buildListingsGeoJson,
  getClusterExpansionTargetZoom,
  getNextStyleTier,
  getStyleForTier,
  type MapStyleTier,
} from "@/lib/domain/map-clustering";
import {
  CORRIDOR_PRESETS,
  RADIUS_OPTIONS_KM,
  createRadiusCircleGeoJson,
  formatDistanceKm,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import type { RouteEtaResult } from "@/lib/domain/route-eta";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Dictionary } from "@/lib/i18n/types";
import {
  hasWebGLSupport,
  loadMapLibreModule,
  type MapLibreModule,
} from "@/lib/map/maplibre-runtime";
import { cn } from "@/lib/utils";
import type { NearbySurplusListing } from "@/services/matching";

const RADIUS_SOURCE_ID = "pr-search-radius-source";
const RADIUS_FILL_LAYER_ID = "pr-search-radius-fill";
const RADIUS_LINE_LAYER_ID = "pr-search-radius-line";

const ACTIVE_ROUTE_SOURCE_ID = "pr-active-route-source";
const ACTIVE_ROUTE_CASING_LAYER_ID = "pr-active-route-casing";
const ACTIVE_ROUTE_LINE_LAYER_ID = "pr-active-route-line";

const LISTINGS_SOURCE_ID = "pr-listings-source";
const CLUSTER_HALO_LAYER_ID = "pr-cluster-halo";
const CLUSTERS_LAYER_ID = "pr-clusters";
const CLUSTER_COUNT_LAYER_ID = "pr-cluster-count";
const UNCLUSTERED_HALO_LAYER_ID = "pr-unclustered-halo";
const UNCLUSTERED_POINT_LAYER_ID = "pr-unclustered-point";
const UNCLUSTERED_LABEL_LAYER_ID = "pr-unclustered-label";

const STYLE_SWITCH_GRACE_MS = 700;
const VECTOR_STYLE_TIMEOUT_MS = 6500;
const RASTER_STYLE_TIMEOUT_MS = 10_000;

function getZoomForRadiusKm(radiusKm: number): number {
  if (radiusKm <= 3) return 13.2;
  if (radiusKm <= 5) return 12.5;
  if (radiusKm <= 10) return 11.6;
  if (radiusKm <= 15) return 11.1;
  return 10.4;
}

function buildPopupElement(listing: NearbySurplusListing, dict: Dictionary): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = "min-w-[180px] max-w-[220px] space-y-1.5";

  const topRow = document.createElement("div");
  topRow.className = "flex items-center justify-between gap-2 pr-6";

  const statusTag = document.createElement("span");
  statusTag.className = "font-mono text-xs font-semibold uppercase tracking-wider";
  statusTag.style.color = URGENCY_HEX[listing.visual_urgency];
  statusTag.textContent = dict.rescue.popupUrgency[listing.visual_urgency];
  topRow.appendChild(statusTag);

  if (listing.distance_km !== null) {
    const distTag = document.createElement("span");
    distTag.className = "font-mono text-xs text-ink-secondary";
    distTag.textContent = formatDistanceKm(listing.distance_km);
    topRow.appendChild(distTag);
  }
  wrapper.appendChild(topRow);

  const titleEl = document.createElement("p");
  titleEl.className = "text-xs font-semibold leading-snug text-ink-primary";
  titleEl.textContent = listing.title;
  wrapper.appendChild(titleEl);

  const orgEl = document.createElement("p");
  orgEl.className = "text-xs text-ink-secondary";
  orgEl.textContent = listing.donor?.organization_name ?? listing.pickup_address;
  wrapper.appendChild(orgEl);

  const metricsEl = document.createElement("p");
  metricsEl.className = "font-mono text-xs font-medium text-brand";
  metricsEl.textContent = `${listing.quantity_portions} ${dict.common.portionsUnit} (${listing.weight_kg.toFixed(1)} kg)`;
  wrapper.appendChild(metricsEl);

  return wrapper;
}

function ensureRadiusOverlay(map: MapLibreMap, center: GeoCoordinate, radiusKm: number): void {
  try {
    if (!map.getStyle()) {
      return;
    }

    const feature = createRadiusCircleGeoJson(center.longitude, center.latitude, radiusKm);
    const existingSource = map.getSource(RADIUS_SOURCE_ID) as GeoJSONSource | undefined;

    if (existingSource) {
      existingSource.setData(feature);
      return;
    }

    map.addSource(RADIUS_SOURCE_ID, {
      type: "geojson",
      data: feature,
    });

    map.addLayer({
      id: RADIUS_FILL_LAYER_ID,
      type: "fill",
      source: RADIUS_SOURCE_ID,
      paint: {
        "fill-color": "#0F5132",
        "fill-opacity": 0.06,
      },
    });

    map.addLayer({
      id: RADIUS_LINE_LAYER_ID,
      type: "line",
      source: RADIUS_SOURCE_ID,
      paint: {
        "line-color": "#0F5132",
        "line-width": 1.5,
        "line-opacity": 0.45,
        "line-dasharray": [3, 2],
      },
    });
  } catch {
    // Non-fatal: map continues without radius overlay if style is mid-transition.
  }
}

function ensureActiveRouteOverlay(map: MapLibreMap, route: RouteEtaResult | null): void {
  try {
    if (!map.getStyle()) {
      return;
    }

    const emptyCollection = {
      type: "FeatureCollection" as const,
      features: [] as Array<{
        type: "Feature";
        properties: Record<string, string>;
        geometry: { type: "LineString"; coordinates: [number, number][] };
      }>,
    };

    const data =
      route && route.coordinates.length >= 2
        ? {
            type: "FeatureCollection" as const,
            features: [
              {
                type: "Feature" as const,
                properties: { source: route.source },
                geometry: {
                  type: "LineString" as const,
                  coordinates: route.coordinates,
                },
              },
            ],
          }
        : emptyCollection;

    const existingSource = map.getSource(ACTIVE_ROUTE_SOURCE_ID) as GeoJSONSource | undefined;
    if (existingSource) {
      existingSource.setData(data);
    } else {
      map.addSource(ACTIVE_ROUTE_SOURCE_ID, {
        type: "geojson",
        data,
      });
    }

    const beforeLayer = map.getLayer(CLUSTER_HALO_LAYER_ID) ? CLUSTER_HALO_LAYER_ID : undefined;

    if (!map.getLayer(ACTIVE_ROUTE_CASING_LAYER_ID)) {
      map.addLayer(
        {
          id: ACTIVE_ROUTE_CASING_LAYER_ID,
          type: "line",
          source: ACTIVE_ROUTE_SOURCE_ID,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#FFFFFF",
            "line-width": 5.5,
            "line-opacity": 0.9,
          },
        },
        beforeLayer,
      );
    }

    if (!map.getLayer(ACTIVE_ROUTE_LINE_LAYER_ID)) {
      map.addLayer(
        {
          id: ACTIVE_ROUTE_LINE_LAYER_ID,
          type: "line",
          source: ACTIVE_ROUTE_SOURCE_ID,
          layout: { "line-join": "round", "line-cap": "round" },
          paint: {
            "line-color": "#0F5132",
            "line-width": 3,
            "line-opacity": 0.9,
          },
        },
        beforeLayer,
      );
    }

    if (route && map.getLayer(ACTIVE_ROUTE_LINE_LAYER_ID)) {
      map.setPaintProperty(
        ACTIVE_ROUTE_LINE_LAYER_ID,
        "line-dasharray",
        route.source === "haversine_fallback" ? [2.5, 2] : [1, 0],
      );
    }
  } catch {
    // Non-fatal: style may be transitioning.
  }
}

function ensureClusteredListingsLayers(
  map: MapLibreMap,
  listings: readonly NearbySurplusListing[],
  selectedListingId: string | null,
): void {
  try {
    const style = map.getStyle();
    if (!style) {
      return;
    }

    const geojson = buildListingsGeoJson(listings, selectedListingId);
    const existingSource = map.getSource(LISTINGS_SOURCE_ID) as GeoJSONSource | undefined;

    if (existingSource) {
      existingSource.setData(geojson);
    } else {
      map.addSource(LISTINGS_SOURCE_ID, {
        type: "geojson",
        data: geojson,
        cluster: MAP_CLUSTER_CONFIG.cluster,
        clusterMaxZoom: MAP_CLUSTER_CONFIG.clusterMaxZoom,
        clusterRadius: MAP_CLUSTER_CONFIG.clusterRadius,
        clusterProperties: {
          total_portions: ["+", ["get", "quantity_portions"]],
          max_urgency_rank: ["max", ["get", "urgency_rank"]],
        },
      });
    }

    if (!map.getLayer(CLUSTER_HALO_LAYER_ID)) {
      map.addLayer({
        id: CLUSTER_HALO_LAYER_ID,
        type: "circle",
        source: LISTINGS_SOURCE_ID,
        filter: ["has", "point_count"],
        paint: {
          "circle-color": ["case", [">=", ["get", "max_urgency_rank"], 3], "#DC2626", "#0F5132"],
          "circle-opacity": 0.16,
          "circle-radius": ["step", ["get", "point_count"], 25, 4, 29, 8, 34],
        },
      });
    }

    if (!map.getLayer(CLUSTERS_LAYER_ID)) {
      map.addLayer({
        id: CLUSTERS_LAYER_ID,
        type: "circle",
        source: LISTINGS_SOURCE_ID,
        filter: ["has", "point_count"],
        paint: {
          "circle-color": ["case", [">=", ["get", "max_urgency_rank"], 3], "#C2410C", "#0F5132"],
          "circle-radius": ["step", ["get", "point_count"], 18, 4, 21, 8, 25],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": "#FFFFFF",
        },
      });
    }

    if (!map.getLayer(UNCLUSTERED_HALO_LAYER_ID)) {
      map.addLayer({
        id: UNCLUSTERED_HALO_LAYER_ID,
        type: "circle",
        source: LISTINGS_SOURCE_ID,
        filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "is_selected"], 1]],
        paint: {
          "circle-color": ["get", "urgency_color"],
          "circle-opacity": 0.22,
          "circle-radius": 24,
        },
      });
    }

    if (!map.getLayer(UNCLUSTERED_POINT_LAYER_ID)) {
      map.addLayer({
        id: UNCLUSTERED_POINT_LAYER_ID,
        type: "circle",
        source: LISTINGS_SOURCE_ID,
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": [
            "case",
            ["==", ["get", "is_selected"], 1],
            ["get", "urgency_color"],
            "#FFFFFF",
          ],
          "circle-radius": ["case", ["==", ["get", "is_selected"], 1], 18, 15],
          "circle-stroke-width": 2.5,
          "circle-stroke-color": ["get", "urgency_color"],
        },
      });
    }

    const styleHasGlyphs = typeof style.glyphs === "string" && style.glyphs.length > 0;
    if (styleHasGlyphs) {
      if (!map.getLayer(CLUSTER_COUNT_LAYER_ID)) {
        map.addLayer({
          id: CLUSTER_COUNT_LAYER_ID,
          type: "symbol",
          source: LISTINGS_SOURCE_ID,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 12,
            "text-allow-overlap": true,
          },
          paint: {
            "text-color": "#FFFFFF",
          },
        });
      }

      if (!map.getLayer(UNCLUSTERED_LABEL_LAYER_ID)) {
        map.addLayer({
          id: UNCLUSTERED_LABEL_LAYER_ID,
          type: "symbol",
          source: LISTINGS_SOURCE_ID,
          filter: ["!", ["has", "point_count"]],
          layout: {
            "text-field": ["get", "portions_label"],
            "text-font": ["Noto Sans Regular"],
            "text-size": 10.5,
            "text-allow-overlap": true,
          },
          paint: {
            "text-color": ["case", ["==", ["get", "is_selected"], 1], "#FFFFFF", "#111827"],
          },
        });
      }
    }
  } catch {
    // Non-fatal: style may be switching tiers; next style.load will re-attach layers.
  }
}

function fitMapToListings(
  maplibregl: MapLibreModule,
  map: MapLibreMap,
  listings: readonly NearbySurplusListing[],
  fallbackCenter: GeoCoordinate,
  duration: number,
): void {
  const validPoints = listings.filter(
    (item): item is NearbySurplusListing & { latitude: number; longitude: number } =>
      item.latitude !== null && item.longitude !== null,
  );

  if (validPoints.length === 0) {
    map.flyTo({
      center: [fallbackCenter.longitude, fallbackCenter.latitude],
      zoom: 11.2,
      duration,
      essential: true,
    });
    return;
  }

  if (validPoints.length === 1) {
    const only = validPoints[0]!;
    map.flyTo({
      center: [only.longitude, only.latitude],
      zoom: 13.0,
      duration,
      essential: true,
    });
    return;
  }

  const bounds = new maplibregl.LngLatBounds();
  for (const item of validPoints) {
    bounds.extend([item.longitude, item.latitude]);
  }

  map.fitBounds(bounds, {
    padding: { top: 60, right: 60, bottom: 60, left: 60 },
    maxZoom: 12.6,
    duration,
    essential: true,
  });
}

function projectFallbackCoordinate(
  latitude: number | null,
  longitude: number | null,
  index: number,
): { x: number; y: number } {
  if (latitude === null || longitude === null) {
    return { x: 24 + (index % 3) * 26, y: 30 + Math.floor(index / 3) * 28 };
  }
  const normX = ((longitude - 106.55) / (107.7 - 106.55)) * 72 + 14;
  const normY = ((latitude - -6.12) / (-6.96 - -6.12)) * 64 + 18;
  return {
    x: Math.max(12, Math.min(88, normX)),
    y: Math.max(16, Math.min(82, normY)),
  };
}

/**
 * Interactive Warm-Utility fallback corridor map shown only when WebGL or MapLibre
 * cannot initialize in the host browser/environment. Never breaks hydration or controls.
 */
function CorridorPinFallback({
  listings,
  selectedListingId,
  onSelectListing,
  ariaLabel,
  portionsUnit,
}: {
  listings: readonly NearbySurplusListing[];
  selectedListingId: string | null;
  onSelectListing: (listingId: string) => void;
  ariaLabel: string;
  portionsUnit: string;
}) {
  return (
    <div
      data-testid="rescue-map-fallback"
      role="region"
      aria-label={ariaLabel}
      className="relative h-full min-h-[300px] w-full overflow-hidden bg-subtle"
    >
      <svg
        className="h-full w-full"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <defs>
          <pattern id="prFallbackGrid" width="10" height="10" patternUnits="userSpaceOnUse">
            <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#E5E7EB" strokeWidth="0.4" />
          </pattern>
        </defs>
        <rect width="100" height="100" fill="#F3F4F0" />
        <rect width="100" height="100" fill="url(#prFallbackGrid)" />
        <path
          d="M 16 38 Q 42 30 60 44 T 84 74"
          fill="none"
          stroke="#0F5132"
          strokeOpacity="0.25"
          strokeWidth="0.6"
          strokeDasharray="1.5 1.5"
        />
      </svg>

      {listings.map((item, idx) => {
        const pos = projectFallbackCoordinate(item.latitude, item.longitude, idx);
        const isSelected = item.id === selectedListingId;
        const color = URGENCY_HEX[item.visual_urgency];
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={isSelected}
            aria-label={`${item.title}, ${item.quantity_portions} ${portionsUnit}`}
            onClick={() => onSelectListing(item.id)}
            style={{
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              backgroundColor: isSelected ? color : "#FFFFFF",
              borderColor: color,
              color: isSelected ? "#FFFFFF" : "#111827",
            }}
            className={cn(
              "absolute flex min-h-[36px] -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-full border px-2.5 py-1 font-mono text-xs font-semibold shadow-sm transition-colors",
              isSelected ? "z-20 ring-2 ring-brand/40" : "z-10 hover:ring-2 hover:ring-border",
            )}
          >
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: isSelected ? "#FFFFFF" : color }}
              aria-hidden="true"
            />
            <span>{item.quantity_portions}p</span>
          </button>
        );
      })}

      <div className="pointer-events-none absolute bottom-2.5 right-2.5 flex items-center gap-1.5 rounded-md border border-border bg-surface/95 px-2.5 py-1 font-mono text-xs text-ink-secondary shadow-sm">
        <MapPin className="h-3 w-3 text-brand" strokeWidth={1.75} aria-hidden="true" />
        <span>Jabodetabek · Bandung</span>
      </div>
    </div>
  );
}

interface MapErrorBoundaryProps {
  fallback: ReactNode;
  children: ReactNode;
}

interface MapErrorBoundaryState {
  hasError: boolean;
}

class MapErrorBoundary extends Component<MapErrorBoundaryProps, MapErrorBoundaryState> {
  state: MapErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): MapErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(): void {
    // Contained gracefully via interactive Warm-Utility corridor pin fallback.
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback;
    }
    return this.props.children;
  }
}

export interface RescueMapProps {
  listings: readonly NearbySurplusListing[];
  center: GeoCoordinate;
  radiusKm: number;
  selectedListingId: string | null;
  onSelectListing: (listingId: string) => void;
  onCenterChange?: (center: GeoCoordinate, label?: string) => void;
  onRadiusChange?: (radiusKm: number) => void;
  mode?: "full" | "preview";
  fitBoundsKey?: string;
  routeOverlay?: RouteEtaResult | null;
  className?: string;
}

function RescueMapInner({
  listings,
  center,
  radiusKm,
  selectedListingId,
  onSelectListing,
  onCenterChange,
  onRadiusChange,
  mode = "full",
  fitBoundsKey,
  routeOverlay = null,
  className,
}: RescueMapProps) {
  const { locale, dict } = useI18n();
  const isPreview = mode === "preview";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const maplibreRef = useRef<MapLibreModule | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const centerMarkerRef = useRef<Marker | null>(null);
  const activePopupRef = useRef<Popup | null>(null);

  const styleTierRef = useRef<MapStyleTier>(0);
  const styleSwitchedAtRef = useRef<number>(0);
  const mapReadyRef = useRef<boolean>(false);

  const onSelectListingRef = useRef(onSelectListing);
  const listingsRef = useRef(listings);
  const selectedIdRef = useRef(selectedListingId);
  const prevSyncedSelectedIdRef = useRef<string | null>(selectedListingId);
  const centerRef = useRef(center);
  const radiusKmRef = useRef(radiusKm);
  const routeOverlayRef = useRef(routeOverlay);
  const dictRef = useRef(dict);

  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [styleTier, setStyleTier] = useState<MapStyleTier>(0);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  useEffect(() => {
    onSelectListingRef.current = onSelectListing;
  }, [onSelectListing]);

  useEffect(() => {
    listingsRef.current = listings;
  }, [listings]);

  useEffect(() => {
    selectedIdRef.current = selectedListingId;
  }, [selectedListingId]);

  useEffect(() => {
    centerRef.current = center;
  }, [center]);

  useEffect(() => {
    radiusKmRef.current = radiusKm;
  }, [radiusKm]);

  useEffect(() => {
    routeOverlayRef.current = routeOverlay;
  }, [routeOverlay]);

  useEffect(() => {
    dictRef.current = dict;
  }, [dict]);

  // Lazily load maplibre-gl inside useEffect with resilient 3-tier style fallback and native GeoJSON clustering
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    if (!hasWebGLSupport()) {
      setMapUnavailable(true);
      return;
    }

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let watchdogTimer: number | null = null;

    const clearWatchdog = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
      }
    };

    const showPopupForListing = (
      maplibregl: MapLibreModule,
      map: MapLibreMap,
      listing: NearbySurplusListing,
    ) => {
      if (isPreview || listing.latitude === null || listing.longitude === null) {
        return;
      }
      activePopupRef.current?.remove();
      activePopupRef.current = new maplibregl.Popup({
        offset: 20,
        maxWidth: "230px",
        closeButton: true,
        closeOnClick: false,
        focusAfterOpen: false,
      })
        .setLngLat([listing.longitude, listing.latitude])
        .setDOMContent(buildPopupElement(listing, dictRef.current))
        .addTo(map);
    };

    void (async () => {
      try {
        const maplibregl = await loadMapLibreModule();
        if (cancelled || !containerRef.current) {
          return;
        }
        if (!maplibregl) {
          setMapUnavailable(true);
          return;
        }

        styleTierRef.current = 0;
        styleSwitchedAtRef.current = Date.now();
        mapReadyRef.current = false;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: getStyleForTier(0),
          center: [centerRef.current.longitude, centerRef.current.latitude],
          zoom: isPreview ? 10.5 : getZoomForRadiusKm(radiusKmRef.current),
          attributionControl: { compact: true },
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

        const scheduleWatchdog = (tier: MapStyleTier) => {
          clearWatchdog();
          const timeoutMs = tier === 2 ? RASTER_STYLE_TIMEOUT_MS : VECTOR_STYLE_TIMEOUT_MS;
          watchdogTimer = window.setTimeout(() => {
            if (cancelled || mapReadyRef.current) {
              return;
            }
            const nextTier = getNextStyleTier(styleTierRef.current);
            if (nextTier !== null) {
              advanceStyleTier();
            } else {
              setMapUnavailable(true);
            }
          }, timeoutMs);
        };

        const advanceStyleTier = () => {
          if (cancelled || mapReadyRef.current) {
            return;
          }
          const nextTier = getNextStyleTier(styleTierRef.current);
          if (nextTier === null) {
            return;
          }
          styleTierRef.current = nextTier;
          styleSwitchedAtRef.current = Date.now();
          setStyleTier(nextTier);
          try {
            map.setStyle(getStyleForTier(nextTier));
            scheduleWatchdog(nextTier);
          } catch {
            setMapUnavailable(true);
          }
        };

        const syncStyleLayers = (shouldFitPreview: boolean) => {
          if (cancelled) return;
          clearWatchdog();
          mapReadyRef.current = true;
          setMapReady(true);

          if (!isPreview) {
            ensureRadiusOverlay(map, centerRef.current, radiusKmRef.current);
          }
          ensureClusteredListingsLayers(map, listingsRef.current, selectedIdRef.current);
          if (!isPreview) {
            ensureActiveRouteOverlay(map, routeOverlayRef.current);
          }

          if (isPreview && shouldFitPreview) {
            fitMapToListings(maplibregl, map, listingsRef.current, centerRef.current, 0);
          }
        };

        map.on("style.load", () => {
          syncStyleLayers(true);
        });

        map.on("load", () => {
          syncStyleLayers(true);
        });

        map.on("idle", () => {
          if (!cancelled && !mapReadyRef.current) {
            syncStyleLayers(true);
          }
        });

        // Native cluster click: expand & zoom into the clicked cluster smoothly
        map.on("click", CLUSTERS_LAYER_ID, (event) => {
          const features = map.queryRenderedFeatures(event.point, {
            layers: [CLUSTERS_LAYER_ID],
          });
          const clusterFeature = features[0];
          const clusterId = clusterFeature?.properties?.cluster_id;
          if (
            !clusterFeature ||
            typeof clusterId !== "number" ||
            clusterFeature.geometry.type !== "Point"
          ) {
            return;
          }
          const source = map.getSource(LISTINGS_SOURCE_ID) as GeoJSONSource | undefined;
          if (!source) {
            return;
          }
          const coordinates = clusterFeature.geometry.coordinates as [number, number];
          void source
            .getClusterExpansionZoom(clusterId)
            .then((expansionZoom) => {
              if (cancelled) return;
              map.easeTo({
                center: coordinates,
                zoom: getClusterExpansionTargetZoom(expansionZoom, map.getZoom()),
                duration: 480,
                essential: true,
              });
            })
            .catch(() => {
              // Ignore if cluster source changed mid-interaction.
            });
        });

        // Unclustered listing point click: select listing and open detail popup
        map.on("click", UNCLUSTERED_POINT_LAYER_ID, (event) => {
          const feature = event.features?.[0];
          const listingId = feature?.properties?.id;
          if (typeof listingId !== "string") {
            return;
          }
          onSelectListingRef.current(listingId);
          const matched = listingsRef.current.find((item) => item.id === listingId);
          if (matched) {
            showPopupForListing(maplibregl, map, matched);
          }
        });

        const setPointerCursor = () => {
          map.getCanvas().style.cursor = "pointer";
        };
        const resetCursor = () => {
          map.getCanvas().style.cursor = "";
        };

        map.on("mouseenter", CLUSTERS_LAYER_ID, setPointerCursor);
        map.on("mouseleave", CLUSTERS_LAYER_ID, resetCursor);
        map.on("mouseenter", UNCLUSTERED_POINT_LAYER_ID, setPointerCursor);
        map.on("mouseleave", UNCLUSTERED_POINT_LAYER_ID, resetCursor);

        map.on("error", () => {
          if (cancelled || mapReadyRef.current) {
            return;
          }
          // Ignore aborted requests emitted right after switching styles
          if (Date.now() - styleSwitchedAtRef.current < STYLE_SWITCH_GRACE_MS) {
            return;
          }
          if (getNextStyleTier(styleTierRef.current) !== null) {
            advanceStyleTier();
          }
        });

        maplibreRef.current = maplibregl;
        mapRef.current = map;
        scheduleWatchdog(0);

        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            try {
              map.resize();
            } catch {
              // Ignore transient resize errors.
            }
          });
          resizeObserver.observe(containerRef.current);
        }
      } catch {
        if (!cancelled) {
          setMapUnavailable(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearWatchdog();
      resizeObserver?.disconnect();
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      centerMarkerRef.current?.remove();
      centerMarkerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      maplibreRef.current = null;
      mapReadyRef.current = false;
      setMapReady(false);
    };
    // Intentionally initialize map once on mount; dynamic updates handled by dedicated effects
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const centerLat = center.latitude;
  const centerLng = center.longitude;

  // Full mode: update center marker, radius overlay, and smooth camera viewport when center or radius changes
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || isPreview) {
      return;
    }

    const currentCenter: GeoCoordinate = { latitude: centerLat, longitude: centerLng };

    if (!centerMarkerRef.current) {
      const originEl = document.createElement("div");
      originEl.className = "h-3.5 w-3.5 rounded-full border-2 border-white bg-[#0F5132] shadow-sm";
      originEl.title = dict.rescue.searchOriginTitle;
      centerMarkerRef.current = new maplibregl.Marker({ element: originEl })
        .setLngLat([centerLng, centerLat])
        .addTo(map);
    } else {
      centerMarkerRef.current.setLngLat([centerLng, centerLat]);
      centerMarkerRef.current.getElement().title = dict.rescue.searchOriginTitle;
    }

    if (mapReady) {
      ensureRadiusOverlay(map, currentCenter, radiusKm);
    }

    map.flyTo({
      center: [centerLng, centerLat],
      zoom: getZoomForRadiusKm(radiusKm),
      duration: 600,
      essential: true,
    });
  }, [isPreview, centerLat, centerLng, radiusKm, mapReady, dict.rescue.searchOriginTitle]);

  // Preview mode: auto-fit bounds cleanly whenever the corridor filter or visible listing set changes
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !isPreview || !mapReady) {
      return;
    }

    fitMapToListings(maplibregl, map, listings, { latitude: centerLat, longitude: centerLng }, 600);
  }, [isPreview, fitBoundsKey, listings, centerLat, centerLng, mapReady]);

  // Synchronize native GeoJSON clustered source whenever listings or selection changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) {
      return;
    }

    ensureClusteredListingsLayers(map, listings, selectedListingId);
  }, [listings, selectedListingId, mapReady, styleTier]);

  // Synchronize route polyline overlay in full rescue mode
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || isPreview) {
      return;
    }

    ensureActiveRouteOverlay(map, routeOverlay);
  }, [routeOverlay, mapReady, isPreview, styleTier]);

  // Bidirectional sync: in full mode pan/zoom into newly selected listing and update popup copy
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || isPreview || !mapReady) {
      return;
    }

    if (!selectedListingId) {
      prevSyncedSelectedIdRef.current = null;
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      return;
    }

    const selectionChanged = prevSyncedSelectedIdRef.current !== selectedListingId;
    prevSyncedSelectedIdRef.current = selectedListingId;

    const selected = listings.find((item) => item.id === selectedListingId);
    if (!selected || selected.latitude === null || selected.longitude === null) {
      activePopupRef.current?.remove();
      activePopupRef.current = null;
      return;
    }

    if (selectionChanged) {
      const currentZoom = map.getZoom();
      map.easeTo({
        center: [selected.longitude, selected.latitude],
        zoom: currentZoom < 14.2 ? 14.5 : currentZoom,
        duration: 450,
        essential: true,
      });

      activePopupRef.current?.remove();
      activePopupRef.current = new maplibregl.Popup({
        offset: 20,
        maxWidth: "230px",
        closeButton: true,
        closeOnClick: false,
        focusAfterOpen: false,
      })
        .setLngLat([selected.longitude, selected.latitude])
        .setDOMContent(buildPopupElement(selected, dict))
        .addTo(map);
      return;
    }

    // If locale changed while a popup is open, re-render its localized copy without moving the camera
    if (activePopupRef.current?.isOpen()) {
      activePopupRef.current.setDOMContent(buildPopupElement(selected, dict));
    }
  }, [selectedListingId, listings, isPreview, mapReady, locale, dict]);

  function handleNearMe() {
    if (!onCenterChange) {
      return;
    }
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError(dict.rescue.geoUnavailable);
      return;
    }

    setIsLocating(true);
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        onCenterChange(
          {
            latitude: Number(position.coords.latitude.toFixed(5)),
            longitude: Number(position.coords.longitude.toFixed(5)),
          },
          dict.rescue.currentLocationLabel,
        );
      },
      (err) => {
        setIsLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED ? dict.rescue.geoDenied : dict.rescue.geoFailed,
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  return (
    <div
      className={cn(
        "flex h-full w-full min-w-0 max-w-full flex-col overflow-hidden bg-surface",
        isPreview ? "min-h-[320px]" : "min-h-[420px] rounded-lg border border-border",
        className,
      )}
    >
      {/* Docked Map Toolbar (Full Mode Only) */}
      {!isPreview ? (
        <div className="shrink-0 space-y-2 border-b border-border bg-surface p-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleNearMe}
              disabled={isLocating}
              className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-brand bg-brand px-2.5 text-xs font-semibold text-brand-foreground transition-colors hover:bg-brand-hover disabled:opacity-60"
            >
              {isLocating ? (
                <Loader2
                  className="h-3.5 w-3.5 animate-spin"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              ) : (
                <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              )}
              {dict.rescue.nearMe}
            </button>

            {CORRIDOR_PRESETS.map((preset) => {
              const isActive =
                Math.abs(center.latitude - preset.latitude) < 0.01 &&
                Math.abs(center.longitude - preset.longitude) < 0.01;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    setGeoError(null);
                    onCenterChange?.(
                      { latitude: preset.latitude, longitude: preset.longitude },
                      preset.label,
                    );
                  }}
                  className={cn(
                    "min-h-[40px] shrink-0 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors",
                    isActive
                      ? "border-brand bg-brand-mint font-semibold text-brand"
                      : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex min-w-0 flex-wrap items-center gap-1"
              role="group"
              aria-label={dict.rescue.radiusGroupAria}
            >
              <span className="px-1 font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                {dict.rescue.radiusLabel}
              </span>
              {RADIUS_OPTIONS_KM.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={radiusKm === option}
                  onClick={() => onRadiusChange?.(option)}
                  className={cn(
                    "min-h-[36px] whitespace-nowrap rounded-md px-2.5 font-mono text-xs font-semibold transition-colors",
                    radiusKm === option
                      ? "bg-brand text-brand-foreground"
                      : "border border-border bg-subtle/60 text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {option} km
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-2.5 font-mono text-xs text-ink-secondary sm:flex">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-status-critical" aria-hidden="true" />
                &lt;2h
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-status-urgent" aria-hidden="true" />
                2-4h
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-status-ok" aria-hidden="true" />
                &gt;4h
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Unobstructed MapLibre Canvas or Interactive Warm-Utility Fallback */}
      <div className="relative min-h-[300px] w-full min-w-0 max-w-full flex-1 overflow-hidden bg-subtle">
        {mapUnavailable ? (
          <CorridorPinFallback
            listings={listings}
            selectedListingId={selectedListingId}
            onSelectListing={onSelectListing}
            ariaLabel={dict.rescue.interactiveMapAria}
            portionsUnit={dict.common.portionsUnit}
          />
        ) : (
          <div
            ref={containerRef}
            data-testid="rescue-map-region"
            data-clustered="true"
            data-style-tier={String(styleTier)}
            className="h-full w-full"
            role="region"
            aria-label={dict.rescue.interactiveMapAria}
          />
        )}

        {isPreview ? (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 hidden items-center gap-2.5 rounded-md border border-border bg-surface/95 px-2.5 py-1 font-mono text-xs text-ink-secondary shadow-sm sm:flex">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-status-critical" aria-hidden="true" />
              &lt;2h
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-status-urgent" aria-hidden="true" />
              2-4h
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-status-ok" aria-hidden="true" />
              &gt;4h
            </span>
          </div>
        ) : null}

        {!isPreview && routeOverlay ? (
          <div
            data-testid="rescue-map-eta-pill"
            className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-md border border-brand/35 bg-surface/95 px-3 py-1.5 font-mono text-xs text-ink-primary shadow-sm tabular-nums"
          >
            <span className="inline-flex items-center gap-1 font-semibold text-brand">
              <Route className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {routeOverlay.distanceKm.toFixed(1)} km
            </span>
            <span className="text-border">|</span>
            <span className="inline-flex items-center gap-1 font-semibold text-ink-primary">
              <Clock className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
              {dict.routing.etaLabel} {routeOverlay.durationMinutes} {dict.routing.minutesUnit}
            </span>
            <span className="hidden text-xs text-ink-secondary sm:inline">
              •{" "}
              {routeOverlay.source === "osrm"
                ? dict.routing.sourceOsrm
                : dict.routing.sourceFallback}
            </span>
          </div>
        ) : null}

        {!isPreview && geoError ? (
          <div
            role="status"
            className="absolute bottom-10 left-3 right-3 z-10 rounded-md border border-status-urgent/40 bg-status-urgentTint px-3 py-2 text-xs text-status-urgentInk sm:right-auto sm:max-w-sm"
          >
            {geoError}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function RescueMap(props: RescueMapProps) {
  const { dict } = useI18n();

  return (
    <MapErrorBoundary
      fallback={
        <div
          className={cn(
            "flex h-full w-full min-w-0 max-w-full flex-col overflow-hidden bg-surface",
            props.mode === "preview"
              ? "min-h-[320px]"
              : "min-h-[420px] rounded-lg border border-border",
            props.className,
          )}
        >
          <CorridorPinFallback
            listings={props.listings}
            selectedListingId={props.selectedListingId}
            onSelectListing={props.onSelectListing}
            ariaLabel={dict.rescue.interactiveMapAria}
            portionsUnit={dict.common.portionsUnit}
          />
        </div>
      }
    >
      <RescueMapInner {...props} />
    </MapErrorBoundary>
  );
}
