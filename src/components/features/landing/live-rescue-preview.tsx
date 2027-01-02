"use client";

import { motion, useInView } from "framer-motion";
import { ArrowRight, MapPin, Package, ShieldCheck, Thermometer } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { NearbySurplusListing } from "@/services/matching";

const MapPlaceholder = () => (
  <div
    className="flex h-full min-h-[340px] w-full flex-col justify-between bg-subtle p-4"
    role="status"
    aria-label="Loading interactive corridor map"
  >
    <div className="flex gap-2">
      <Skeleton className="h-8 w-20 rounded-md" />
      <Skeleton className="h-8 w-24 rounded-md" />
    </div>
    <div className="space-y-2">
      <Skeleton className="h-4 w-44" />
      <Skeleton className="h-3 w-56" />
    </div>
  </div>
);

const RescueMap = dynamic(
  () => import("@/components/features/map/rescue-map").then((mod) => mod.RescueMap),
  {
    ssr: false,
    loading: MapPlaceholder,
  },
);

type CorridorCity = "all" | "Jakarta" | "Tangerang" | "Bandung";

const CORRIDOR_CENTERS: Readonly<Record<CorridorCity, GeoCoordinate>> = {
  all: {
    latitude: DEFAULT_SEARCH_COORDINATES.latitude,
    longitude: DEFAULT_SEARCH_COORDINATES.longitude,
  },
  Jakarta: {
    latitude: -6.2088,
    longitude: 106.8229,
  },
  Tangerang: {
    latitude: -6.3016,
    longitude: 106.6524,
  },
  Bandung: {
    latitude: -6.9178,
    longitude: 107.6094,
  },
};

function inferCityFromListing(listing: NearbySurplusListing): Exclude<CorridorCity, "all"> {
  const addr = listing.pickup_address.toLowerCase();
  if (addr.includes("bandung")) return "Bandung";
  if (addr.includes("tangerang") || addr.includes("bsd")) return "Tangerang";
  return "Jakarta";
}

interface LiveRescuePreviewProps {
  listings: readonly NearbySurplusListing[];
  source: "supabase" | "demo";
  initialNowIso?: string;
}

export function LiveRescuePreview({ listings, source, initialNowIso }: LiveRescuePreviewProps) {
  const { dict, locale } = useI18n();
  const mapContainer = useRef<HTMLDivElement>(null);
  const loadMap = useInView(mapContainer, { once: true, margin: "400px 0px" });
  const [cityFilter, setCityFilter] = useState<CorridorCity>("all");
  const [selectedId, setSelectedId] = useState<string>(listings[0]?.id ?? "");

  const filteredListings = useMemo(() => {
    if (cityFilter === "all") {
      return listings.slice(0, 6);
    }
    return listings.filter((item) => inferCityFromListing(item) === cityFilter).slice(0, 6);
  }, [listings, cityFilter]);

  const activeListing =
    filteredListings.find((item) => item.id === selectedId) ?? filteredListings[0] ?? null;

  const corridorCenter = CORRIDOR_CENTERS[cityFilter];

  return (
    <div className="grid w-full min-w-0 overflow-hidden rounded-[24px] border border-border bg-surface lg:grid-cols-12 lg:divide-x lg:divide-border">
      {/* 60% Desktop Width: Live Interactive MapLibre GL Corridor Preview */}
      <div className="flex min-w-0 flex-col lg:col-span-7">
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                {dict.landing.corridorEyebrowPrefix} ·{" "}
                {source === "supabase" ? dict.landing.corridorLiveDb : dict.landing.corridorSeeded}
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink-primary">
                {dict.landing.corridorTitle}
              </h2>
            </div>
            <div
              className="flex flex-wrap gap-1.5"
              role="group"
              aria-label={dict.landing.cityFilterAria}
            >
              {(["all", "Jakarta", "Tangerang", "Bandung"] as const).map((city) => (
                <button
                  key={city}
                  type="button"
                  aria-pressed={cityFilter === city}
                  onClick={() => setCityFilter(city)}
                  className={cn(
                    "min-h-[38px] rounded-md border px-3 text-xs font-semibold transition-colors",
                    cityFilter === city
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {city === "all" ? dict.landing.allCorridors : city}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-1 flex-col">
          <div
            ref={mapContainer}
            className="relative h-[340px] w-full min-w-0 max-w-full overflow-hidden sm:h-[390px] lg:min-h-[420px] lg:flex-1"
          >
            {loadMap ? (
              <RescueMap
                mode="preview"
                fitBoundsKey={cityFilter}
                listings={filteredListings}
                center={corridorCenter}
                radiusKm={DEFAULT_RADIUS_KM}
                selectedListingId={activeListing?.id ?? null}
                onSelectListing={setSelectedId}
              />
            ) : (
              <MapPlaceholder />
            )}
          </div>

          {/* Docked Active Listing Summary Footer */}
          {activeListing ? (
            <motion.div
              key={activeListing.id}
              initial={{ opacity: 0.7, y: 3 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.15 }}
              className="border-t border-border bg-subtle/60 px-4 py-3.5 sm:px-5"
            >
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
                      {inferCityFromListing(activeListing)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-semibold text-ink-primary">
                    {activeListing.title}
                  </p>
                  <p className="truncate text-xs text-ink-secondary">
                    {activeListing.donor?.organization_name ?? activeListing.pickup_address}
                  </p>
                </div>
                <Button asChild size="sm" className="shrink-0 self-start sm:self-auto">
                  <Link
                    href={
                      "/rescue?city=" +
                      inferCityFromListing(activeListing).toLowerCase() +
                      "&radius=25&listing=" +
                      encodeURIComponent(activeListing.id)
                    }
                  >
                    {locale === "id" ? "Lihat detail" : "View details"}
                    <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </motion.div>
          ) : null}
        </div>
      </div>

      {/* 40% Desktop Width: Scrollable Live Rescue Dispatch Queue */}
      <div className="flex min-w-0 flex-col border-t border-border lg:col-span-5 lg:border-t-0">
        <div className="border-b border-border px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                {dict.landing.queueEyebrow}
              </p>
              <h2 className="mt-1 text-lg font-semibold tracking-tight text-ink-primary">
                {dict.landing.queueTitle}
              </h2>
            </div>
            <Badge variant="brand" className="shrink-0 font-mono tracking-wider">
              {filteredListings.length} {dict.landing.activeBadgeSuffix}
            </Badge>
          </div>
        </div>

        <div className="flex-1 divide-y divide-border">
          {filteredListings.map((item) => {
            const isSelected = activeListing?.id === item.id;

            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(item.id)}
                className={cn(
                  "w-full min-w-0 border-l-2 p-4 text-left transition-colors hover:bg-subtle/70",
                  isSelected
                    ? "border-l-brand bg-brand-mint/60"
                    : "border-l-transparent bg-transparent",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-primary">{item.title}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-secondary">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.pickup_address}</span>
                    </p>
                  </div>
                  <LiveCountdownBadge safeUntil={item.safe_until} initialNowIso={initialNowIso} />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                  <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-ink-primary">
                      <Package
                        className="h-3.5 w-3.5 text-ink-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {item.quantity_portions} {dict.common.portionsUnit} (
                      {item.weight_kg.toFixed(1)} kg)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {dict.common.storageShort[item.storage_type]}
                    </span>
                  </div>
                  {item.donor ? (
                    <span className="inline-flex min-w-0 items-center gap-1 text-xs">
                      <ShieldCheck
                        className="h-3.5 w-3.5 shrink-0 text-brand"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">
                        {item.donor.organization_name ?? item.donor.full_name}
                      </span>
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
