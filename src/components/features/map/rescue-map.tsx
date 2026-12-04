"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Loader2 } from "lucide-react";
import {
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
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

const URGENCY_LABEL: Readonly<Record<VisualUrgency, string>> = {
  ok: "FRESH >4H",
  urgent: "URGENT 2-4H",
  critical: "CRITICAL <2H",
  expired: "EXPIRED",
};

function getZoomForRadiusKm(radiusKm: number): number {
  if (radiusKm <= 3) return 13.2;
  if (radiusKm <= 5) return 12.5;
  if (radiusKm <= 10) return 11.6;
  if (radiusKm <= 15) return 11.1;
  return 10.4;
}

function buildPopupElement(listing: NearbySurplusListing): HTMLDivElement {
  const wrapper = document.createElement("div");
  wrapper.className = "min-w-[210px] max-w-[250px] space-y-1.5";

  const topRow = document.createElement("div");
  topRow.className = "flex items-center justify-between gap-2";

  const statusTag = document.createElement("span");
  statusTag.className = "font-mono text-[10px] font-semibold uppercase tracking-wide";
  statusTag.style.color = URGENCY_HEX[listing.visual_urgency];
  statusTag.textContent = URGENCY_LABEL[listing.visual_urgency];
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
  metricsEl.textContent = `${listing.quantity_portions} portions (${listing.weight_kg.toFixed(1)} kg)`;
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

export interface RescueMapProps {
  listings: readonly NearbySurplusListing[];
  center: GeoCoordinate;
  radiusKm: number;
  selectedListingId: string | null;
  onSelectListing: (listingId: string) => void;
  onCenterChange: (center: GeoCoordinate, label?: string) => void;
  onRadiusChange: (radiusKm: number) => void;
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
  className,
}: RescueMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<
    Map<string, { marker: Marker; popup: Popup; button: HTMLButtonElement }>
  >(new Map());
  const centerMarkerRef = useRef<Marker | null>(null);
  const fallbackAppliedRef = useRef(false);
  const onSelectListingRef = useRef(onSelectListing);

  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    onSelectListingRef.current = onSelectListing;
  }, [onSelectListing]);

  // Initialize MapLibre GL map once
  useEffect(() => {
    const container = containerRef.current;
    if (!container || mapRef.current) {
      return;
    }

    const map = new MapLibreMap({
      container,
      style: OPENFREEMAP_POSITRON_STYLE,
      center: [center.longitude, center.latitude],
      zoom: getZoomForRadiusKm(radiusKm),
      attributionControl: { compact: true },
    });

    map.addControl(new NavigationControl({ showCompass: false }), "bottom-right");

    map.on("load", () => {
      setMapReady(true);
      ensureRadiusOverlay(map, center, radiusKm);
    });

    map.on("styledata", () => {
      ensureRadiusOverlay(map, center, radiusKm);
    });

    map.on("error", () => {
      if (!fallbackAppliedRef.current) {
        fallbackAppliedRef.current = true;
        map.setStyle(CARTO_POSITRON_RASTER_STYLE);
      }
    });

    mapRef.current = map;

    const markerStore = markersRef.current;
    return () => {
      for (const entry of markerStore.values()) {
        entry.popup.remove();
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

  // Update center marker, radius overlay, and smooth camera viewport when center or radius changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const currentCenter: GeoCoordinate = { latitude: centerLat, longitude: centerLng };

    if (!centerMarkerRef.current) {
      const originEl = document.createElement("div");
      originEl.className = "h-3.5 w-3.5 rounded-full border-2 border-white bg-[#0F5132] shadow-sm";
      originEl.title = "Search origin";
      centerMarkerRef.current = new Marker({ element: originEl })
        .setLngLat([centerLng, centerLat])
        .addTo(map);
    } else {
      centerMarkerRef.current.setLngLat([centerLng, centerLat]);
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
  }, [centerLat, centerLng, radiusKm, mapReady]);

  // Synchronize listing pins and popups
  useEffect(() => {
    const map = mapRef.current;
    if (!map) {
      return;
    }

    const store = markersRef.current;
    for (const entry of store.values()) {
      entry.popup.remove();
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
      button.setAttribute("aria-label", `${listing.title}, ${listing.quantity_portions} portions`);
      button.className = cn(
        "flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[11px] font-semibold transition-transform cursor-pointer",
        listing.visual_urgency === "critical" && "pr-pin-critical",
        isSelected ? "scale-110 z-20" : "hover:scale-105 z-10",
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

      const popup = new Popup({
        offset: 18,
        closeButton: true,
        closeOnClick: false,
      }).setDOMContent(buildPopupElement(listing));

      button.addEventListener("click", (event) => {
        event.stopPropagation();
        onSelectListingRef.current(listing.id);
      });

      const marker = new Marker({ element: button, anchor: "center" })
        .setLngLat([listing.longitude, listing.latitude])
        .setPopup(popup)
        .addTo(map);

      store.set(listing.id, { marker, popup, button });
    }
  }, [listings, selectedListingId]);

  // Bidirectional sync: pan to selected listing and open its popup
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedListingId) {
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
        if (!entry.popup.isOpen()) {
          entry.marker.togglePopup();
        }
      } else if (entry.popup.isOpen()) {
        entry.popup.remove();
      }
    }
  }, [selectedListingId]);

  function handleNearMe() {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError("Browser geolocation is unavailable on this device.");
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
          "Current Location",
        );
      },
      (err) => {
        setIsLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. Select a city hub or enable GPS."
            : "Unable to determine your GPS position right now.",
        );
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  return (
    <div
      className={cn(
        "relative h-full min-h-[380px] w-full overflow-hidden rounded-lg border border-border bg-subtle",
        className,
      )}
    >
      <div ref={containerRef} className="h-full w-full" aria-label="Interactive surplus map" />

      {/* Top Overlay Controls: Corridor Presets, Near Me & PostGIS Radius */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-wrap items-start justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-lg border border-border bg-surface/95 p-1.5">
          <button
            type="button"
            onClick={handleNearMe}
            disabled={isLocating}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-brand bg-brand px-2.5 text-xs font-semibold text-white transition-colors hover:bg-brand-hover disabled:opacity-60"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            )}
            Near Me
          </button>

          {CORRIDOR_PRESETS.map((preset) => {
            const isActive =
              Math.abs(center.latitude - preset.latitude) < 0.01 &&
              Math.abs(center.longitude - preset.longitude) < 0.01;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setGeoError(null);
                  onCenterChange(
                    { latitude: preset.latitude, longitude: preset.longitude },
                    preset.label,
                  );
                }}
                className={cn(
                  "min-h-[36px] rounded-md border px-2.5 text-xs font-medium transition-colors",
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

        {/* PostGIS Radius Selector */}
        <div
          className="pointer-events-auto flex items-center gap-1 rounded-lg border border-border bg-surface/95 p-1.5"
          role="group"
          aria-label="Search radius in kilometers"
        >
          <span className="px-1.5 font-mono text-[10px] font-semibold uppercase text-ink-secondary">
            Radius
          </span>
          {RADIUS_OPTIONS_KM.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => onRadiusChange(option)}
              className={cn(
                "min-h-[36px] rounded-md px-2.5 font-mono text-xs font-semibold transition-colors",
                radiusKm === option
                  ? "bg-brand text-white"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
              )}
            >
              {option} km
            </button>
          ))}
        </div>
      </div>

      {/* Geolocation Error Banner */}
      {geoError ? (
        <div
          role="status"
          className="absolute bottom-12 left-3 right-3 z-10 rounded-md border border-status-urgent/40 bg-amber-50 px-3 py-2 text-xs text-ink-primary sm:right-auto sm:max-w-sm"
        >
          {geoError}
        </div>
      ) : null}

      {/* Bottom-Left Urgency Legend */}
      <div className="pointer-events-none absolute bottom-3 left-3 z-10 hidden items-center gap-3 rounded-md border border-border bg-surface/95 px-3 py-1.5 font-mono text-[11px] text-ink-secondary sm:flex">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-status-critical" aria-hidden="true" />
          &lt;2h
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-status-urgent" aria-hidden="true" />
          2-4h
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-status-ok" aria-hidden="true" />
          &gt;4h
        </span>
      </div>
    </div>
  );
}
