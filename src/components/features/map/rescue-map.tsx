"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Loader2 } from "lucide-react";
import {
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type GeoJSONSource,
  type StyleSpecification,
} from "maplibre-gl";
import { useEffect, useRef, useState } from "react";
import {
  CORRIDOR_PRESETS,
  RADIUS_OPTIONS_KM,
  createRadiusCircleGeoJson,
  formatDistanceKm,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Dictionary } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { NearbySurplusListing } from "@/services/matching";
import type { VisualUrgency } from "@/types/database";

const OPENFREEMAP_POSITRON_STYLE = "https://tiles.openfreemap.org/styles/positron";

const CARTO_POSITRON_RASTER_STYLE: StyleSpecification = {
  version: 8,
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

const RADIUS_SOURCE_ID = "pr-search-radius-source";
const RADIUS_FILL_LAYER_ID = "pr-search-radius-fill";
const RADIUS_LINE_LAYER_ID = "pr-search-radius-line";

const URGENCY_HEX: Readonly<Record<VisualUrgency, string>> = {
  ok: "#15803D",
  urgent: "#D97706",
  critical: "#DC2626",
  expired: "#6B7280",
};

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
  statusTag.className = "font-mono text-[10px] font-semibold uppercase tracking-wide";
  statusTag.style.color = URGENCY_HEX[listing.visual_urgency];
  statusTag.textContent = dict.rescue.popupUrgency[listing.visual_urgency];
  topRow.appendChild(statusTag);

  if (listing.distance_km !== null) {
    const distTag = document.createElement("span");
    distTag.className = "font-mono text-[10px] text-[#4B5563]";
    distTag.textContent = formatDistanceKm(listing.distance_km);
    topRow.appendChild(distTag);
  }
  wrapper.appendChild(topRow);

  const titleEl = document.createElement("p");
  titleEl.className = "text-xs font-semibold leading-snug text-[#111827]";
  titleEl.textContent = listing.title;
  wrapper.appendChild(titleEl);

  const orgEl = document.createElement("p");
  orgEl.className = "text-[11px] text-[#4B5563]";
  orgEl.textContent = listing.donor?.organization_name ?? listing.pickup_address;
  wrapper.appendChild(orgEl);

  const metricsEl = document.createElement("p");
  metricsEl.className = "font-mono text-[11px] font-medium text-[#0F5132]";
  metricsEl.textContent = `${listing.quantity_portions} ${dict.common.portionsUnit} (${listing.weight_kg.toFixed(1)} kg)`;
  wrapper.appendChild(metricsEl);

  return wrapper;
}

function ensureRadiusOverlay(map: MapLibreMap, center: GeoCoordinate, radiusKm: number): void {
  if (!map.isStyleLoaded()) {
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
}

/**
 * Separates clustered markers in screen space (preview mode) so pins never visually overlap
 * at wide corridor zoom levels while snapping back to exact coordinates when zoomed in.
 */
function applyMarkerAntiCollisionOffsets(
  map: MapLibreMap,
  store: Map<string, { marker: Marker; popup: Popup | null; button: HTMLButtonElement }>,
): void {
  const entries = Array.from(store.values());
  if (entries.length <= 1) {
    for (const entry of entries) {
      entry.marker.setOffset([0, 0]);
    }
    return;
  }

  const placed: Array<{ x: number; y: number }> = [];
  const minDx = 54;
  const minDy = 30;

  for (const entry of entries) {
    const lngLat = entry.marker.getLngLat();
    const base = map.project([lngLat.lng, lngLat.lat]);
    let offsetX = 0;
    let offsetY = 0;

    const collides = (cx: number, cy: number) =>
      placed.some((p) => Math.abs(p.x - cx) < minDx && Math.abs(p.y - cy) < minDy);

    if (collides(base.x, base.y)) {
      const candidateOffsets: ReadonlyArray<readonly [number, number]> = [
        [0, -32],
        [56, 0],
        [0, 32],
        [-56, 0],
        [46, -30],
        [-46, -30],
        [46, 30],
        [-46, 30],
        [0, -64],
        [0, 64],
        [84, -20],
        [-84, 20],
      ];

      for (const [dx, dy] of candidateOffsets) {
        if (!collides(base.x + dx, base.y + dy)) {
          offsetX = dx;
          offsetY = dy;
          break;
        }
      }
    }

    entry.marker.setOffset([offsetX, offsetY]);
    placed.push({ x: base.x + offsetX, y: base.y + offsetY });
  }
}

function fitMapToListings(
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

  const bounds = new LngLatBounds();
  for (const item of validPoints) {
    bounds.extend([item.longitude, item.latitude]);
  }

  map.fitBounds(bounds, {
    padding: { top: 64, right: 64, bottom: 64, left: 64 },
    maxZoom: 12.6,
    duration,
    essential: true,
  });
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
  className?: string;
}

export function RescueMap({
  listings,
  center,
  radiusKm,
  selectedListingId,
  onSelectListing,
  onCenterChange,
  onRadiusChange,
  mode = "full",
  fitBoundsKey,
  className,
}: RescueMapProps) {
  const { locale, dict } = useI18n();
  const isPreview = mode === "preview";
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<
    Map<string, { marker: Marker; popup: Popup | null; button: HTMLButtonElement }>
  >(new Map());
  const centerMarkerRef = useRef<Marker | null>(null);
  const fallbackAppliedRef = useRef(false);
  const onSelectListingRef = useRef(onSelectListing);
  const listingsRef = useRef(listings);
  const centerRef = useRef(center);

  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    onSelectListingRef.current = onSelectListing;
  }, [onSelectListing]);

  useEffect(() => {
    listingsRef.current = listings;
  }, [listings]);

  useEffect(() => {
    centerRef.current = center;
  }, [center]);

  // Initialize MapLibre GL map once
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    setWorkerUrl(new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).toString());

    const map = new MapLibreMap({
      container,
      style: OPENFREEMAP_POSITRON_STYLE,
      center: [center.longitude, center.latitude],
      zoom: isPreview ? 10.5 : getZoomForRadiusKm(radiusKm),
      attributionControl: { compact: true },
    });

    map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");

    map.on("load", () => {
      setMapReady(true);
      if (isPreview) {
        fitMapToListings(map, listingsRef.current, centerRef.current, 0);
        applyMarkerAntiCollisionOffsets(map, markersRef.current);
      } else {
        ensureRadiusOverlay(map, centerRef.current, radiusKm);
      }
    });

    if (!isPreview) {
      map.on("styledata", () => {
        ensureRadiusOverlay(map, centerRef.current, radiusKm);
      });
    } else {
      map.on("zoomend", () => {
        applyMarkerAntiCollisionOffsets(map, markersRef.current);
      });
      map.on("moveend", () => {
        applyMarkerAntiCollisionOffsets(map, markersRef.current);
      });
    }

    map.on("error", () => {
      if (!fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        map.setStyle(CARTO_POSITRON_RASTER_STYLE);
      }
    });

    mapRef.current = map;

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        map.resize();
        if (isPreview) {
          applyMarkerAntiCollisionOffsets(map, markersRef.current);
        }
      });
      resizeObserver.observe(container);
    }

    const markerStore = markersRef.current;
    return () => {
      resizeObserver?.disconnect();
      for (const entry of markerStore.values()) {
        entry.popup?.remove();
        entry.marker.remove();
      }
      markerStore.clear();
      centerMarkerRef.current?.remove();
      centerMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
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
    if (!map || isPreview) {
      return;
    }

    const currentCenter: GeoCoordinate = { latitude: centerLat, longitude: centerLng };

    if (!centerMarkerRef.current) {
      const originEl = document.createElement("div");
      originEl.className = "h-3.5 w-3.5 rounded-full border-2 border-white bg-[#0F5132] shadow-sm";
      originEl.title = dict.rescue.searchOriginTitle;
      centerMarkerRef.current = new Marker({ element: originEl })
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
    if (!map || !isPreview) {
      return;
    }

    fitMapToListings(map, listings, { latitude: centerLat, longitude: centerLng }, 600);
  }, [isPreview, fitBoundsKey, listings, centerLat, centerLng]);

  // Synchronize listing pins and popups
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const store = markersRef.current;
    for (const entry of store.values()) {
      entry.popup?.remove();
      entry.marker.remove();
    }
    store.clear();

    for (const listing of listings) {
      if (listing.latitude === null || listing.longitude === null) {
        continue;
      }

      const isSelected = listing.id === selectedListingId;
      const color = URGENCY_HEX[listing.visual_urgency];

      const button = document.createElement("button");
      button.type = "button";
      button.setAttribute(
        "aria-label",
        `${listing.title}, ${listing.quantity_portions} ${dict.common.portionsUnit}`,
      );
      button.setAttribute("aria-pressed", String(isSelected));
      button.className = cn(
        "flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[11px] font-semibold transition-all duration-200 cursor-pointer shadow-sm",
        listing.visual_urgency === "critical" && "pr-pin-critical",
        isSelected
          ? "scale-110 z-20 ring-2 ring-[#0F5132]/30 ring-offset-1"
          : "hover:scale-105 z-10",
      );
      button.style.backgroundColor = isSelected ? color : "#FFFFFF";
      button.style.borderColor = color;
      button.style.color = isSelected ? "#FFFFFF" : "#111827";

      const dot = document.createElement("span");
      dot.className = "h-2 w-2 rounded-full shrink-0";
      dot.style.backgroundColor = isSelected ? "#FFFFFF" : color;
      button.appendChild(dot);

      const label = document.createElement("span");
      label.textContent = `${listing.quantity_portions}p`;
      button.appendChild(label);

      const popup = isPreview
        ? null
        : new Popup({
            offset: 18,
            maxWidth: "230px",
            closeButton: true,
            closeOnClick: false,
            focusAfterOpen: false,
          }).setDOMContent(buildPopupElement(listing, dict));

      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelectListingRef.current(listing.id);
      });

      const marker = new Marker({ element: button, anchor: "center" }).setLngLat([
        listing.longitude,
        listing.latitude,
      ]);

      if (popup) {
        marker.setPopup(popup);
      }

      marker.addTo(map);
      store.set(listing.id, { marker, popup, button });
    }

    if (isPreview) {
      applyMarkerAntiCollisionOffsets(map, store);
    }
  }, [listings, selectedListingId, locale, dict, isPreview]);

  // Bidirectional sync: in full mode pan to selected listing and open its popup
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedListingId || isPreview) {
      return;
    }

    const store = markersRef.current;
    for (const [id, entry] of store.entries()) {
      if (id === selectedListingId) {
        const lngLat = entry.marker.getLngLat();
        map.easeTo({
          center: [lngLat.lng, lngLat.lat],
          duration: 450,
        });
        if (entry.popup && !entry.popup.isOpen()) {
          entry.marker.togglePopup();
        }
      } else if (entry.popup?.isOpen()) {
        entry.popup.remove();
      }
    }
  }, [selectedListingId, isPreview]);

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
        <div className="shrink-0 space-y-2 border-b border-border bg-surface p-2.5">
          <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={handleNearMe}
              disabled={isLocating}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-brand bg-brand px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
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
                    "min-h-[36px] shrink-0 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors",
                    isActive
                      ? "border-brand bg-brand-mint text-brand font-semibold"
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
              <span className="px-1 font-mono text-[10px] font-semibold uppercase text-ink-secondary">
                {dict.rescue.radiusLabel}
              </span>
              {RADIUS_OPTIONS_KM.map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={radiusKm === option}
                  onClick={() => onRadiusChange?.(option)}
                  className={cn(
                    "min-h-[32px] whitespace-nowrap rounded-md px-2 font-mono text-xs font-semibold transition-colors",
                    radiusKm === option
                      ? "bg-brand text-white"
                      : "border border-border bg-subtle/60 text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {option} km
                </button>
              ))}
            </div>

            <div className="hidden items-center gap-2.5 font-mono text-[10px] text-ink-secondary sm:flex">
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

      {/* Unobstructed MapLibre Canvas */}
      <div className="relative min-h-[300px] w-full min-w-0 max-w-full flex-1 overflow-hidden bg-subtle">
        <div
          ref={containerRef}
          data-testid="rescue-map-region"
          className="h-full w-full"
          role="region"
          aria-label={dict.rescue.interactiveMapAria}
        />

        {isPreview ? (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-10 hidden items-center gap-2.5 rounded-md border border-border bg-surface/95 px-2.5 py-1 font-mono text-[10px] text-ink-secondary sm:flex">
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
