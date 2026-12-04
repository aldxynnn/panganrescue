"use client";

import { motion } from "framer-motion";
import { ArrowRight, MapPin, Package, ShieldCheck, Thermometer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { NearbySurplusListing } from "@/services/matching";
import type { StorageType } from "@/types/database";

type CorridorCity = "all" | "Jakarta" | "Tangerang" | "Bandung";

const STORAGE_LABEL: Record<StorageType, string> = {
  ambient: "Ambient",
  chilled: "Chilled 4C",
  frozen: "Frozen -18C",
};

function inferCityFromListing(listing: NearbySurplusListing): Exclude<CorridorCity, "all"> {
  const addr = listing.pickup_address.toLowerCase();
  if (addr.includes("bandung")) return "Bandung";
  if (addr.includes("tangerang") || addr.includes("bsd")) return "Tangerang";
  return "Jakarta";
}

function projectToPreviewCanvas(
  latitude: number | null,
  longitude: number | null,
  index: number,
): { x: number; y: number } {
  if (latitude === null || longitude === null) {
    return { x: 25 + (index % 3) * 24, y: 35 + Math.floor(index / 3) * 28 };
  }
  // Map West Java / Jabodetabek corridor bounds (lng 106.55..107.70, lat -6.96..-6.12)
  const normX = ((longitude - 106.55) / (107.7 - 106.55)) * 74 + 13;
  const normY = ((latitude - -6.12) / (-6.96 - -6.12)) * 66 + 16;
  return {
    x: Math.max(12, Math.min(88, normX)),
    y: Math.max(14, Math.min(80, normY)),
  };
}

interface LiveRescuePreviewProps {
  listings: readonly NearbySurplusListing[];
  source: "supabase" | "demo";
}

export function LiveRescuePreview({ listings, source }: LiveRescuePreviewProps) {
  const [cityFilter, setCityFilter] = useState<CorridorCity>("all");
  const [selectedId, setSelectedId] = useState<string>(listings[0]?.id ?? "");

  const filteredListings = useMemo(() => {
    if (cityFilter === "all") {
      return listings.slice(0, 5);
    }
    return listings.filter((item) => inferCityFromListing(item) === cityFilter).slice(0, 5);
  }, [listings, cityFilter]);

  const activeListing =
    filteredListings.find((item) => item.id === selectedId) ??
    filteredListings[0] ??
    listings[0] ??
    null;

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* 60% Desktop Width: Spatial Corridor Dispatch Map Preview */}
      <Card className="overflow-hidden lg:col-span-7">
        <CardHeader className="border-b border-border bg-surface pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                PostGIS Corridor Dispatch ·{" "}
                {source === "supabase" ? "Live Database" : "Seeded Corridor"}
              </p>
              <CardTitle className="mt-1 text-lg">Jabodetabek &amp; Bandung Rescue Grid</CardTitle>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter corridor city">
              {(["all", "Jakarta", "Tangerang", "Bandung"] as const).map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setCityFilter(city)}
                  className={cn(
                    "min-h-[36px] rounded-md border px-3 text-xs font-semibold transition-colors",
                    cityFilter === city
                      ? "border-brand bg-brand text-white"
                      : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {city === "all" ? "All Corridors" : city}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="relative h-[330px] w-full overflow-hidden bg-subtle sm:h-[370px]">
            <svg
              className="h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <pattern id="rescueGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#E5E7EB" strokeWidth="0.35" />
                </pattern>
              </defs>
              <rect width="100" height="100" fill="#F3F4F0" />
              <rect width="100" height="100" fill="url(#rescueGrid)" />
              <path
                d="M 18 42 Q 36 32 54 38 T 82 72"
                fill="none"
                stroke="#0F5132"
                strokeOpacity="0.28"
                strokeWidth="0.6"
                strokeDasharray="1.5 1.5"
              />
            </svg>

            {filteredListings.map((item, idx) => {
              const point = projectToPreviewCanvas(item.latitude, item.longitude, idx);
              const isSelected = activeListing?.id === item.id;
              const city = inferCityFromListing(item);

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  aria-label={`Select ${item.title} in ${city}`}
                  className={cn(
                    "absolute flex min-h-[36px] -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors",
                    isSelected
                      ? "z-20 border-brand bg-brand text-white"
                      : "z-10 border-border bg-surface text-ink-primary hover:border-brand",
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      item.visual_urgency === "critical" && "bg-status-critical",
                      item.visual_urgency === "urgent" && "bg-status-urgent",
                      item.visual_urgency === "ok" && "bg-status-ok",
                      item.visual_urgency === "expired" && "bg-status-expired",
                      isSelected && "ring-2 ring-white",
                    )}
                  />
                  <span className="font-mono text-[11px]">{item.quantity_portions}p</span>
                </button>
              );
            })}

            {activeListing ? (
              <motion.div
                key={activeListing.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="absolute inset-x-3 bottom-3 rounded-lg border border-border bg-surface p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-brand">
                        {inferCityFromListing(activeListing)}
                      </span>
                      {activeListing.latitude !== null && activeListing.longitude !== null ? (
                        <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                          {activeListing.latitude.toFixed(4)}, {activeListing.longitude.toFixed(4)}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-0.5 truncate text-sm font-semibold text-ink-primary">
                      {activeListing.title}
                    </p>
                    <p className="truncate text-xs text-ink-secondary">
                      {activeListing.donor?.organization_name ?? activeListing.pickup_address}
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <Link href="/rescue">
                      Open Live Map
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  </Button>
                </div>
              </motion.div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* 40% Desktop Width: Scrollable Live Rescue Feed */}
      <Card className="flex flex-col lg:col-span-5">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Expiry State Machine Feed
              </p>
              <CardTitle className="mt-1 text-lg">Live Safe-Window Queue</CardTitle>
            </div>
            <Badge variant="brand" className="font-mono">
              {filteredListings.length} ACTIVE
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex-1 divide-y divide-border p-0">
          {filteredListings.map((item) => {
            const isSelected = activeListing?.id === item.id;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedId(item.id)}
                className={cn(
                  "w-full p-4 text-left transition-colors hover:bg-subtle/70",
                  isSelected && "bg-brand-mint/45",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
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
                  <LiveCountdownBadge safeUntil={item.safe_until} />
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                  <div className="flex items-center gap-3 font-mono tabular-nums">
                    <span className="inline-flex items-center gap-1 font-medium text-ink-primary">
                      <Package
                        className="h-3.5 w-3.5 text-ink-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {item.quantity_portions} porsi ({item.weight_kg.toFixed(1)} kg)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {STORAGE_LABEL[item.storage_type]}
                    </span>
                  </div>
                  {item.donor ? (
                    <span className="inline-flex items-center gap-1 text-[11px]">
                      <ShieldCheck
                        className="h-3.5 w-3.5 text-brand"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {item.donor.organization_name ?? item.donor.full_name}
                    </span>
                  ) : null}
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
