"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useQuery } from "@tanstack/react-query";
import { Clock, ExternalLink, Loader2, Navigation, Route } from "lucide-react";
import type { GeoJSONSource, Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { getNextStyleTier, getStyleForTier, type MapStyleTier } from "@/lib/domain/map-clustering";
import type { GeoCoordinate } from "@/lib/domain/matching";
import { buildHaversineRouteEta, type RouteEtaResult } from "@/lib/domain/route-eta";
import { buildGoogleMapsDirectionsUrl } from "@/lib/domain/whatsapp";
import { useI18n } from "@/lib/i18n/i18n-provider";
import {
  hasWebGLSupport,
  loadMapLibreModule,
  type MapLibreModule,
} from "@/lib/map/maplibre-runtime";
import { cn } from "@/lib/utils";

const ROUTE_SOURCE_ID = "pr-courier-route-source";
const ROUTE_CASING_LAYER_ID = "pr-courier-route-casing";
const ROUTE_LINE_LAYER_ID = "pr-courier-route-line";

interface RouteEtaApiResponse {
  route?: RouteEtaResult;
  cached?: boolean;
}

export interface CourierRoutePanelProps {
  origin: GeoCoordinate;
  destination: GeoCoordinate;
  originLabel?: string;
  destinationLabel?: string;
  compact?: boolean;
  className?: string;
}

function ensureRouteLineLayers(map: MapLibreMap, route: RouteEtaResult): void {
  try {
    if (!map.getStyle()) {
      return;
    }

    const feature = {
      type: "Feature" as const,
      properties: { source: route.source },
      geometry: {
        type: "LineString" as const,
        coordinates: route.coordinates,
      },
    };

    const existingSource = map.getSource(ROUTE_SOURCE_ID) as GeoJSONSource | undefined;
    if (existingSource) {
      existingSource.setData(feature);
    } else {
      map.addSource(ROUTE_SOURCE_ID, {
        type: "geojson",
        data: feature,
      });
    }

    if (!map.getLayer(ROUTE_CASING_LAYER_ID)) {
      map.addLayer({
        id: ROUTE_CASING_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#FFFFFF",
          "line-width": 6,
          "line-opacity": 0.9,
        },
      });
    }

    if (!map.getLayer(ROUTE_LINE_LAYER_ID)) {
      map.addLayer({
        id: ROUTE_LINE_LAYER_ID,
        type: "line",
        source: ROUTE_SOURCE_ID,
        layout: {
          "line-join": "round",
          "line-cap": "round",
        },
        paint: {
          "line-color": "#0F5132",
          "line-width": 3.5,
          "line-opacity": 0.92,
          ...(route.source === "haversine_fallback" ? { "line-dasharray": [2.5, 2] } : {}),
        },
      });
    } else if (route.source === "haversine_fallback") {
      map.setPaintProperty(ROUTE_LINE_LAYER_ID, "line-dasharray", [2.5, 2]);
    } else {
      map.setPaintProperty(ROUTE_LINE_LAYER_ID, "line-dasharray", [1, 0]);
    }
  } catch {
    // Non-fatal while MapLibre style reloads.
  }
}

function fitRouteBounds(
  maplibregl: MapLibreModule,
  map: MapLibreMap,
  coordinates: readonly [number, number][],
): void {
  if (coordinates.length === 0) {
    return;
  }
  const bounds = new maplibregl.LngLatBounds();
  for (const coord of coordinates) {
    bounds.extend(coord);
  }
  map.fitBounds(bounds, {
    padding: { top: 32, right: 32, bottom: 32, left: 32 },
    maxZoom: 14.5,
    duration: 350,
    essential: true,
  });
}

function RouteFallbackCanvas({
  originLabel,
  destinationLabel,
  ariaLabel,
}: {
  originLabel: string;
  destinationLabel: string;
  ariaLabel: string;
}) {
  return (
    <div
      role="region"
      aria-label={ariaLabel}
      data-testid="courier-route-fallback"
      className="relative flex h-[170px] w-full items-center justify-center overflow-hidden rounded-md border border-border bg-subtle"
    >
      <svg className="h-full w-full" viewBox="0 0 240 100" aria-hidden="true">
        <defs>
          <pattern id="prRouteGrid" width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#E5E7EB" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="240" height="100" fill="#F3F4F0" />
        <rect width="240" height="100" fill="url(#prRouteGrid)" />
        <path
          d="M 42 66 Q 120 26 198 52"
          fill="none"
          stroke="#0F5132"
          strokeWidth="2.5"
          strokeDasharray="4 3"
        />
        <circle cx="42" cy="66" r="5" fill="#0F5132" stroke="#FFFFFF" strokeWidth="2" />
        <circle cx="198" cy="52" r="5" fill="#C2410C" stroke="#FFFFFF" strokeWidth="2" />
      </svg>
      <div className="pointer-events-none absolute bottom-2 left-2.5 flex items-center gap-2 rounded border border-border bg-surface/95 px-2 py-0.5 font-mono text-[10px] text-ink-secondary">
        <span className="text-brand font-semibold">{originLabel}</span>
        <span>→</span>
        <span className="text-brand-terracotta font-semibold">{destinationLabel}</span>
      </div>
    </div>
  );
}

export function CourierRoutePanel({
  origin,
  destination,
  originLabel,
  destinationLabel,
  compact = false,
  className,
}: CourierRoutePanelProps) {
  const { dict } = useI18n();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const maplibreRef = useRef<MapLibreModule | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const styleTierRef = useRef<MapStyleTier>(0);
  const mapReadyRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  const routeQuery = useQuery({
    queryKey: [
      "route-eta",
      origin.latitude.toFixed(4),
      origin.longitude.toFixed(4),
      destination.latitude.toFixed(4),
      destination.longitude.toFixed(4),
    ],
    queryFn: async (): Promise<RouteEtaResult> => {
      const params = new URLSearchParams({
        originLat: String(origin.latitude),
        originLng: String(origin.longitude),
        destLat: String(destination.latitude),
        destLng: String(destination.longitude),
      });
      const response = await fetch(`/api/route-eta?${params.toString()}`);
      if (!response.ok) {
        return buildHaversineRouteEta(origin, destination);
      }
      const json = (await response.json()) as RouteEtaApiResponse;
      return json.route ?? buildHaversineRouteEta(origin, destination);
    },
    staleTime: 60_000,
    retry: 1,
  });

  const activeRoute = routeQuery.data ?? buildHaversineRouteEta(origin, destination);
  const activeRouteRef = useRef(activeRoute);
  useEffect(() => {
    activeRouteRef.current = activeRoute;
  }, [activeRoute]);

  useEffect(() => {
    if (compact) {
      return;
    }

    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    if (!hasWebGLSupport()) {
      setMapUnavailable(true);
      return;
    }

    let cancelled = false;
    let watchdog: number | null = null;

    const clearWatchdog = () => {
      if (watchdog !== null) {
        window.clearTimeout(watchdog);
        watchdog = null;
      }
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
        mapReadyRef.current = false;

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: getStyleForTier(0),
          center: [
            (origin.longitude + destination.longitude) / 2,
            (origin.latitude + destination.latitude) / 2,
          ],
          zoom: 12,
          attributionControl: { compact: true },
        });

        const advanceTier = () => {
          if (cancelled || mapReadyRef.current) return;
          const next = getNextStyleTier(styleTierRef.current);
          if (next === null) {
            setMapUnavailable(true);
            return;
          }
          styleTierRef.current = next;
          try {
            map.setStyle(getStyleForTier(next));
          } catch {
            setMapUnavailable(true);
          }
        };

        const syncMap = () => {
          if (cancelled) return;
          clearWatchdog();
          mapReadyRef.current = true;
          setMapReady(true);
          ensureRouteLineLayers(map, activeRouteRef.current);
          fitRouteBounds(maplibregl, map, activeRouteRef.current.coordinates);
        };

        map.on("style.load", syncMap);
        map.on("load", syncMap);
        map.on("error", () => {
          if (!mapReadyRef.current) {
            advanceTier();
          }
        });

        // Origin & destination markers
        const originEl = document.createElement("div");
        originEl.className =
          "h-3.5 w-3.5 rounded-full border-2 border-white bg-[#0F5132] shadow-sm";
        originEl.title = originLabel ?? dict.routing.originPinLabel;

        const destEl = document.createElement("div");
        destEl.className = "h-3.5 w-3.5 rounded-full border-2 border-white bg-[#C2410C] shadow-sm";
        destEl.title = destinationLabel ?? dict.routing.destPinLabel;

        markersRef.current = [
          new maplibregl.Marker({ element: originEl })
            .setLngLat([origin.longitude, origin.latitude])
            .addTo(map),
          new maplibregl.Marker({ element: destEl })
            .setLngLat([destination.longitude, destination.latitude])
            .addTo(map),
        ];

        maplibreRef.current = maplibregl;
        mapRef.current = map;

        watchdog = window.setTimeout(() => {
          if (!cancelled && !mapReadyRef.current) {
            advanceTier();
          }
        }, 6000);
      } catch {
        if (!cancelled) {
          setMapUnavailable(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearWatchdog();
      for (const marker of markersRef.current) {
        marker.remove();
      }
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      maplibreRef.current = null;
      mapReadyRef.current = false;
      setMapReady(false);
    };
    // Initialize route map once on mount for stable WebGL lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact]);

  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = maplibreRef.current;
    if (!map || !maplibregl || !mapReady || compact) {
      return;
    }
    ensureRouteLineLayers(map, activeRoute);
    fitRouteBounds(maplibregl, map, activeRoute.coordinates);
  }, [activeRoute, mapReady, compact]);

  const mapsUrl = buildGoogleMapsDirectionsUrl(destination.latitude, destination.longitude);

  return (
    <div
      data-testid="courier-route-eta-panel"
      className={cn("space-y-2.5 rounded-lg border border-border bg-subtle/40 p-3", className)}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-primary">
            <Route className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} aria-hidden="true" />
            {dict.routing.panelTitle}
          </span>
          <Badge
            variant={activeRoute.source === "osrm" ? "ok" : "default"}
            className="font-mono text-[10px]"
          >
            {activeRoute.source === "osrm" ? dict.routing.sourceOsrm : dict.routing.sourceFallback}
          </Badge>
        </div>

        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
        >
          {dict.routing.openGoogleMaps}
          <ExternalLink className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
        </a>
      </div>

      {/* Distance & ETA Telemetry Strip */}
      <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums">
        {routeQuery.isLoading ? (
          <span className="inline-flex items-center gap-1.5 text-ink-secondary">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" strokeWidth={1.75} />
            {dict.routing.loadingRoute}
          </span>
        ) : (
          <>
            <span
              data-testid="route-eta-distance"
              className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 py-1 font-semibold text-ink-primary"
            >
              <Navigation
                className="h-3.5 w-3.5 text-brand"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              {dict.routing.distanceLabel}: {activeRoute.distanceKm.toFixed(1)} km
            </span>
            <span
              data-testid="route-eta-duration"
              className="inline-flex items-center gap-1 rounded-md border border-brand/30 bg-brand-mint px-2.5 py-1 font-semibold text-brand"
            >
              <Clock className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {dict.routing.etaLabel}: {activeRoute.durationMinutes} {dict.routing.minutesUnit}
            </span>
          </>
        )}
      </div>

      {/* Embedded MapLibre GL Polyline Map */}
      {!compact ? (
        mapUnavailable ? (
          <RouteFallbackCanvas
            originLabel={originLabel ?? dict.routing.originPinLabel}
            destinationLabel={destinationLabel ?? dict.routing.destPinLabel}
            ariaLabel={dict.routing.routeMapAria}
          />
        ) : (
          <div
            ref={containerRef}
            data-testid="courier-route-map"
            role="region"
            aria-label={dict.routing.routeMapAria}
            className="h-[180px] w-full overflow-hidden rounded-md border border-border bg-subtle"
          />
        )
      ) : null}
    </div>
  );
}
