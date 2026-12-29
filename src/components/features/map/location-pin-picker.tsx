"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { Crosshair, Loader2, MapPin, Search } from "lucide-react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { useEffect, useId, useRef, useState } from "react";
import type { GeocodingSuggestion } from "@/lib/domain/geocoding";
import { getNextStyleTier, getStyleForTier, type MapStyleTier } from "@/lib/domain/map-clustering";
import { CORRIDOR_PRESETS } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { hasWebGLSupport, loadMapLibreModule } from "@/lib/map/maplibre-runtime";
import { cn } from "@/lib/utils";

const STYLE_SWITCH_GRACE_MS = 700;
const VECTOR_STYLE_TIMEOUT_MS = 6500;
const RASTER_STYLE_TIMEOUT_MS = 10_000;

export interface LocationPinPickerProps {
  id: string;
  address: string;
  latitude: number;
  longitude: number;
  onAddressChange: (nextAddress: string) => void;
  onCoordinatesChange: (latitude: number, longitude: number) => void;
  errorMessage?: string;
}

export function LocationPinPicker({
  id,
  address,
  latitude,
  longitude,
  onAddressChange,
  onCoordinatesChange,
  errorMessage,
}: LocationPinPickerProps) {
  const { dict } = useI18n();
  const listboxId = useId();

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const skipNextSearchRef = useRef<boolean>(Boolean(address));
  const onCoordinatesChangeRef = useRef(onCoordinatesChange);
  const onAddressChangeRef = useRef(onAddressChange);

  const [suggestions, setSuggestions] = useState<GeocodingSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);
  const [isSearching, setIsSearching] = useState(false);
  const [searchAttempted, setSearchAttempted] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [geoNotice, setGeoNotice] = useState<string | null>(null);
  const [mapUnavailable, setMapUnavailable] = useState(false);

  useEffect(() => {
    onCoordinatesChangeRef.current = onCoordinatesChange;
  }, [onCoordinatesChange]);

  useEffect(() => {
    onAddressChangeRef.current = onAddressChange;
  }, [onAddressChange]);

  // Close suggestion dropdown when clicking outside
  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  // Debounced geocoding autocomplete (Photon primary -> Nominatim fallback via /api/geocode)
  useEffect(() => {
    const trimmed = address.trim();
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }

    if (trimmed.length < 3) {
      setSuggestions([]);
      setSearchAttempted(false);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsSearching(true);
      void (async () => {
        try {
          const response = await fetch(`/api/geocode?q=${encodeURIComponent(trimmed)}&limit=5`, {
            signal: controller.signal,
          });
          if (!response.ok) {
            setSuggestions([]);
            setSearchAttempted(true);
            return;
          }
          const json = (await response.json()) as { results?: GeocodingSuggestion[] };
          setSuggestions(Array.isArray(json.results) ? json.results : []);
          setSearchAttempted(true);
          setActiveIndex(-1);
        } catch {
          if (!controller.signal.aborted) {
            setSuggestions([]);
            setSearchAttempted(true);
          }
        } finally {
          if (!controller.signal.aborted) {
            setIsSearching(false);
          }
        }
      })();
    }, 350);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [address]);

  async function reverseGeocodeAndApply(lat: number, lng: number) {
    try {
      const response = await fetch(`/api/geocode?lat=${lat}&lng=${lng}`);
      if (!response.ok) return;
      const json = (await response.json()) as { address?: string | null };
      if (json.address && json.address.length >= 5) {
        skipNextSearchRef.current = true;
        onAddressChangeRef.current(json.address);
      }
    } catch {
      // Non-fatal: manual address typing remains available.
    }
  }

  // Lazily mount MapLibre GL mini-map with draggable pin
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
    let watchdogTimer: number | null = null;
    let resizeObserver: ResizeObserver | null = null;
    let styleTier: MapStyleTier = 0;
    let styleSwitchedAt = Date.now();
    let styleLoaded = false;

    const clearWatchdog = () => {
      if (watchdogTimer !== null) {
        window.clearTimeout(watchdogTimer);
        watchdogTimer = null;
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

        const map = new maplibregl.Map({
          container: containerRef.current,
          style: getStyleForTier(0),
          center: [longitude, latitude],
          zoom: 13.2,
          attributionControl: { compact: true },
        });

        map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");

        const pinEl = document.createElement("div");
        pinEl.className =
          "flex h-8 w-8 cursor-grab items-center justify-center rounded-full border-2 border-white bg-[#0F5132] text-white shadow-md active:cursor-grabbing";
        pinEl.setAttribute("aria-hidden", "true");
        const innerDot = document.createElement("span");
        innerDot.className = "h-2.5 w-2.5 rounded-full bg-white";
        pinEl.appendChild(innerDot);

        const marker = new maplibregl.Marker({
          element: pinEl,
          draggable: true,
          anchor: "center",
        })
          .setLngLat([longitude, latitude])
          .addTo(map);

        marker.on("dragend", () => {
          const next = marker.getLngLat();
          const nextLat = Number(next.lat.toFixed(6));
          const nextLng = Number(next.lng.toFixed(6));
          onCoordinatesChangeRef.current(nextLat, nextLng);
          void reverseGeocodeAndApply(nextLat, nextLng);
        });

        map.on("click", (event) => {
          const nextLat = Number(event.lngLat.lat.toFixed(6));
          const nextLng = Number(event.lngLat.lng.toFixed(6));
          marker.setLngLat([nextLng, nextLat]);
          onCoordinatesChangeRef.current(nextLat, nextLng);
          void reverseGeocodeAndApply(nextLat, nextLng);
        });

        const scheduleWatchdog = (tier: MapStyleTier) => {
          clearWatchdog();
          const timeoutMs = tier === 2 ? RASTER_STYLE_TIMEOUT_MS : VECTOR_STYLE_TIMEOUT_MS;
          watchdogTimer = window.setTimeout(() => {
            if (cancelled || styleLoaded) return;
            const nextTier = getNextStyleTier(styleTier);
            if (nextTier !== null) {
              advanceStyle();
            } else {
              setMapUnavailable(true);
            }
          }, timeoutMs);
        };

        const advanceStyle = () => {
          if (cancelled || styleLoaded) return;
          const nextTier = getNextStyleTier(styleTier);
          if (nextTier === null) return;
          styleTier = nextTier;
          styleSwitchedAt = Date.now();
          try {
            map.setStyle(getStyleForTier(nextTier));
            scheduleWatchdog(nextTier);
          } catch {
            setMapUnavailable(true);
          }
        };

        const markReady = () => {
          if (cancelled) return;
          styleLoaded = true;
          clearWatchdog();
        };

        map.on("style.load", markReady);
        map.on("load", markReady);
        map.on("idle", markReady);

        map.on("error", () => {
          if (cancelled || styleLoaded) return;
          if (Date.now() - styleSwitchedAt < STYLE_SWITCH_GRACE_MS) return;
          if (getNextStyleTier(styleTier) !== null) {
            advanceStyle();
          }
        });

        mapRef.current = map;
        markerRef.current = marker;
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
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Initialize map once; coordinate updates synchronize via dedicated effect below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep pin & camera synced when latitude/longitude change from autocomplete, presets, or GPS
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) {
      return;
    }

    const current = marker.getLngLat();
    const moved =
      Math.abs(current.lat - latitude) > 0.00001 || Math.abs(current.lng - longitude) > 0.00001;
    if (!moved) {
      return;
    }

    marker.setLngLat([longitude, latitude]);
    map.easeTo({
      center: [longitude, latitude],
      zoom: Math.max(map.getZoom(), 13.5),
      duration: 450,
      essential: true,
    });
  }, [latitude, longitude]);

  function selectSuggestion(item: GeocodingSuggestion) {
    skipNextSearchRef.current = true;
    onAddressChange(item.label);
    onCoordinatesChange(item.latitude, item.longitude);
    setSuggestions([]);
    setDropdownOpen(false);
    setSearchAttempted(false);
    setGeoNotice(null);
  }

  function handleUseCurrentGps() {
    setGeoNotice(null);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoNotice(dict.auth.pinPicker.gpsUnavailable);
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setIsLocating(false);
        const nextLat = Number(position.coords.latitude.toFixed(6));
        const nextLng = Number(position.coords.longitude.toFixed(6));
        onCoordinatesChange(nextLat, nextLng);
        void reverseGeocodeAndApply(nextLat, nextLng);
      },
      () => {
        setIsLocating(false);
        setGeoNotice(dict.auth.pinPicker.gpsDenied);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60_000 },
    );
  }

  const isDropdownVisible =
    dropdownOpen && (isSearching || suggestions.length > 0 || searchAttempted);

  return (
    <div className="space-y-2.5" ref={dropdownRef}>
      {/* Address Search Autocomplete Input */}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-secondary"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isDropdownVisible}
          aria-controls={isDropdownVisible ? listboxId : undefined}
          aria-autocomplete="list"
          aria-activedescendant={
            isDropdownVisible && activeIndex >= 0 && suggestions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          value={address}
          placeholder={dict.auth.addressPlaceholder}
          onFocus={() => setDropdownOpen(true)}
          onChange={(event) => {
            onAddressChange(event.target.value);
            setDropdownOpen(true);
          }}
          onKeyDown={(event) => {
            if (!dropdownOpen || suggestions.length === 0) return;
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setActiveIndex((prev) => (prev + 1) % suggestions.length);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
            } else if (event.key === "Enter" && activeIndex >= 0) {
              event.preventDefault();
              const chosen = suggestions[activeIndex];
              if (chosen) selectSuggestion(chosen);
            } else if (event.key === "Escape") {
              setDropdownOpen(false);
            }
          }}
          className={cn(
            "flex h-11 min-h-[44px] w-full rounded-md border bg-surface pl-9 pr-9 text-sm text-ink-primary placeholder:text-ink-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
            errorMessage ? "border-status-critical" : "border-border",
          )}
        />
        {isSearching ? (
          <Loader2
            className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-brand"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        ) : null}

        {isDropdownVisible ? (
          <div
            id={listboxId}
            role="listbox"
            aria-label={dict.auth.pinPicker.suggestionsAria}
            className="absolute left-0 right-0 top-[calc(100%+4px)] z-30 max-h-56 overflow-y-auto rounded-md border border-border bg-surface shadow-sm"
          >
            {isSearching && suggestions.length === 0 ? (
              <div className="px-3 py-2.5 text-xs text-ink-secondary">
                {dict.auth.pinPicker.searching}
              </div>
            ) : suggestions.length > 0 ? (
              suggestions.map((item, idx) => (
                <button
                  key={item.id}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={idx === activeIndex}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectSuggestion(item)}
                  className={cn(
                    "flex w-full items-start gap-2 border-b border-border/60 px-3 py-2.5 text-left text-xs transition-colors last:border-b-0",
                    idx === activeIndex ? "bg-brand-mint text-ink-primary" : "hover:bg-subtle",
                  )}
                >
                  <MapPin
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-ink-primary">
                      {item.label}
                    </span>
                    <span className="block truncate font-mono text-xs text-ink-secondary tabular-nums">
                      {item.secondaryLabel ? `${item.secondaryLabel} · ` : ""}
                      {item.latitude.toFixed(4)}, {item.longitude.toFixed(4)}
                    </span>
                  </span>
                </button>
              ))
            ) : searchAttempted ? (
              <div className="px-3 py-2.5 text-xs text-ink-secondary">
                {dict.auth.pinPicker.noResults}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Quick Corridor Presets + GPS Button */}
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {CORRIDOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                setGeoNotice(null);
                onCoordinatesChange(preset.latitude, preset.longitude);
                if (address.trim().length < 5) {
                  skipNextSearchRef.current = true;
                  onAddressChange(preset.label);
                }
              }}
              className="min-h-[32px] rounded-md border border-border bg-subtle px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:border-brand hover:text-ink-primary"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={isLocating}
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-md border border-brand/30 bg-brand-mint px-2.5 text-xs font-semibold text-brand transition-colors hover:border-brand disabled:opacity-60"
        >
          {isLocating ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          )}
          {isLocating ? dict.auth.pinPicker.gpsLocating : dict.auth.pinPicker.useGps}
        </button>
      </div>

      {/* Interactive Draggable Pin MapLibre Mini-Map */}
      <div className="overflow-hidden rounded-lg border border-border bg-subtle">
        {mapUnavailable ? (
          <div
            data-testid="register-pin-map-fallback"
            className="flex h-[140px] flex-col items-center justify-center gap-1.5 px-4 text-center text-xs text-ink-secondary"
          >
            <MapPin className="h-5 w-5 text-brand" strokeWidth={1.75} aria-hidden="true" />
            <p>{dict.auth.pinPicker.searchHint}</p>
          </div>
        ) : (
          <div
            ref={containerRef}
            data-testid="register-pin-map"
            role="region"
            aria-label={dict.auth.pinPicker.mapAria}
            className="h-[210px] w-full"
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-3 py-2 text-xs">
          <span className="text-ink-secondary">{dict.auth.pinPicker.dragPinHint}</span>
          <span
            data-testid="register-pin-coords"
            className="font-mono font-semibold text-brand tabular-nums"
          >
            {dict.auth.pinPicker.coordsSaved}: {latitude.toFixed(5)}, {longitude.toFixed(5)}
          </span>
        </div>
      </div>

      {geoNotice ? <p className="text-xs text-status-urgentInk">{geoNotice}</p> : null}
      {errorMessage ? (
        <p className="text-xs font-medium text-status-critical">{errorMessage}</p>
      ) : null}
    </div>
  );
}
