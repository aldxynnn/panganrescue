"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Package,
  Radio,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  X,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useRealtimeListings } from "@/hooks/use-realtime-listings";
import { calculateCo2SavedKg } from "@/lib/domain/impact";
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  formatDistanceKm,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import { cn } from "@/lib/utils";
import {
  FOOD_CATEGORIES,
  FOOD_CATEGORY_LABELS,
  STORAGE_TYPE_LABELS,
  STORAGE_TYPES,
  type FoodCategory,
} from "@/lib/validators/listing";
import type { NearbySurplusListing } from "@/services/matching";
import type { ClaimRow, UserRole } from "@/types/database";

const RescueMap = dynamic(
  () => import("@/components/features/map/rescue-map").then((mod) => mod.RescueMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full min-h-[380px] w-full flex-col justify-between rounded-lg border border-border bg-subtle p-4"
        role="status"
        aria-label="Loading interactive rescue map"
      >
        <div className="flex gap-2">
          <Skeleton className="h-9 w-24" />
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-44" />
          <Skeleton className="h-3 w-64" />
        </div>
      </div>
    ),
  },
);

interface NearbyApiResponse {
  listings?: NearbySurplusListing[];
  source?: "supabase" | "demo";
  error?: { message?: string };
}

export interface RescueWorkspaceProps {
  mode: "public" | "dashboard";
  userRole: UserRole | null;
}

export function RescueWorkspace({ mode, userRole }: RescueWorkspaceProps) {
  const queryClient = useQueryClient();
  const { status: realtimeStatus } = useRealtimeListings();

  const [center, setCenter] = useState<GeoCoordinate>({
    latitude: DEFAULT_SEARCH_COORDINATES.latitude,
    longitude: DEFAULT_SEARCH_COORDINATES.longitude,
  });
  const [centerLabel, setCenterLabel] = useState<string>(DEFAULT_SEARCH_COORDINATES.label);
  const [radiusKm, setRadiusKm] = useState<number>(DEFAULT_RADIUS_KM);
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [storageFilter, setStorageFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedListingId, setSelectedListingId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<"map" | "list">("map");
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [expiredIds, setExpiredIds] = useState<Record<string, true>>({});

  // Claim modal state
  const [claimTarget, setClaimTarget] = useState<NearbySurplusListing | null>(null);
  const [claimPortions, setClaimPortions] = useState<number>(1);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimedResult, setClaimedResult] = useState<ClaimRow | null>(null);

  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const canClaimRole = userRole === "recipient" || userRole === "admin";
  const isAuthenticated = userRole !== null;

  const queryString = useMemo(() => {
    const params = new URLSearchParams({
      lat: String(center.latitude),
      lng: String(center.longitude),
      radiusKm: String(radiusKm),
    });
    if (storageFilter !== "all") params.set("storageType", storageFilter);
    if (categoryFilter !== "all") params.set("foodCategory", categoryFilter);
    return params.toString();
  }, [center.latitude, center.longitude, radiusKm, storageFilter, categoryFilter]);

  const nearbyQuery = useQuery({
    queryKey: [
      "listings",
      "nearby",
      center.latitude,
      center.longitude,
      radiusKm,
      storageFilter,
      categoryFilter,
    ],
    queryFn: async () => {
      const response = await fetch(`/api/listings/nearby?${queryString}`);
      const json = (await response.json()) as NearbyApiResponse;
      if (!response.ok || !json.listings) {
        throw new Error(json.error?.message ?? "Unable to load nearby rescue listings.");
      }
      return {
        listings: json.listings,
        source: json.source ?? "demo",
      };
    },
    refetchInterval: 30_000,
  });

  const filteredListings = useMemo(() => {
    const all = nearbyQuery.data?.listings ?? [];
    if (urgencyFilter === "all") {
      return all;
    }
    return all.filter((item) => item.visual_urgency === urgencyFilter);
  }, [nearbyQuery.data?.listings, urgencyFilter]);

  const selectedListing = useMemo(
    () =>
      filteredListings.find((item) => item.id === selectedListingId) ?? filteredListings[0] ?? null,
    [filteredListings, selectedListingId],
  );

  // Keep selected listing valid as filters change
  useEffect(() => {
    if (filteredListings.length === 0) {
      setSelectedListingId(null);
      setMobileSheetOpen(false);
      return;
    }
    if (!selectedListingId || !filteredListings.some((item) => item.id === selectedListingId)) {
      setSelectedListingId(filteredListings[0]!.id);
    }
  }, [filteredListings, selectedListingId]);

  const claimMutation = useMutation({
    mutationFn: async (payload: { listingId: string; portions: number }) => {
      const response = await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as {
        claim?: ClaimRow;
        error?: { message?: string };
      };
      if (!response.ok || !json.claim) {
        throw new Error(json.error?.message ?? "Unable to claim listing.");
      }
      return json.claim;
    },
    onSuccess: async (claim) => {
      setClaimError(null);
      setClaimedResult(claim);
      setMobileSheetOpen(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["listings"] }),
        queryClient.invalidateQueries({ queryKey: ["claims"] }),
        queryClient.invalidateQueries({ queryKey: ["impact"] }),
      ]);
    },
    onError: (err: Error) => {
      setClaimError(err.message);
    },
  });

  const handleListingExpire = useCallback((listingId: string) => {
    setExpiredIds((prev) => {
      if (prev[listingId]) return prev;
      return { ...prev, [listingId]: true };
    });
  }, []);

  const handleSelectFromMap = useCallback((listingId: string) => {
    setSelectedListingId(listingId);
    setMobileSheetOpen(true);
    const cardEl = cardRefs.current.get(listingId);
    if (cardEl) {
      cardEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, []);

  const handleSelectFromFeed = useCallback((listingId: string) => {
    setSelectedListingId(listingId);
  }, []);

  const handleCenterChange = useCallback((nextCenter: GeoCoordinate, label?: string) => {
    setCenter(nextCenter);
    if (label) {
      setCenterLabel(label);
    }
  }, []);

  function openClaimDrawer(listing: NearbySurplusListing) {
    setClaimTarget(listing);
    setClaimPortions(listing.quantity_portions);
    setClaimError(null);
    setClaimedResult(null);
  }

  function resetFilters() {
    setUrgencyFilter("all");
    setStorageFilter("all");
    setCategoryFilter("all");
    setRadiusKm(25);
  }

  const estimatedClaimCo2 = claimTarget
    ? calculateCo2SavedKg(
        (claimTarget.weight_kg * Math.min(claimPortions, claimTarget.quantity_portions)) /
          Math.max(claimTarget.quantity_portions, 1),
        claimTarget.food_category,
      )
    : 0;

  const dataSource = nearbyQuery.data?.source ?? "demo";

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
              PostGIS Radius Dispatch
            </span>
            <Badge
              variant={realtimeStatus === "subscribed" ? "ok" : "default"}
              className="font-mono text-[10px] uppercase"
            >
              <Radio className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              {realtimeStatus === "subscribed"
                ? "Realtime Live"
                : dataSource === "demo"
                  ? "Demo Corridor Data"
                  : "Polling Sync"}
            </Badge>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            Live Surplus Rescue Map
          </h1>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Showing verified surplus within{" "}
            <span className="font-mono font-semibold text-ink-primary">{radiusKm} km</span> of{" "}
            <span className="font-medium text-ink-primary">{centerLabel}</span>. Urgent windows
            (&le;2h) are prioritized first.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void nearbyQuery.refetch()}
            disabled={nearbyQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", nearbyQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Sync Feed
          </Button>
          {mode === "dashboard" && canClaimRole ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/claims">
                <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                My Claims
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Filter Strip */}
      <Card>
        <CardContent className="grid gap-3 p-3.5 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="rescueUrgencyFilter" className="text-xs text-ink-secondary">
              Urgency Tier
            </Label>
            <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
              <SelectTrigger id="rescueUrgencyFilter">
                <SelectValue placeholder="All urgency tiers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Active Windows</SelectItem>
                <SelectItem value="critical">Critical (&lt; 2h remaining)</SelectItem>
                <SelectItem value="urgent">Urgent (2h–4h remaining)</SelectItem>
                <SelectItem value="ok">Fresh (&gt; 4h remaining)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rescueStorageFilter" className="text-xs text-ink-secondary">
              Storage Tier
            </Label>
            <Select value={storageFilter} onValueChange={setStorageFilter}>
              <SelectTrigger id="rescueStorageFilter">
                <SelectValue placeholder="All storage tiers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Storage Tiers</SelectItem>
                {STORAGE_TYPES.map((storage) => (
                  <SelectItem key={storage} value={storage}>
                    {STORAGE_TYPE_LABELS[storage]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1">
            <Label htmlFor="rescueCategoryFilter" className="text-xs text-ink-secondary">
              Food Category
            </Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="rescueCategoryFilter">
                <SelectValue placeholder="All food categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Food Categories</SelectItem>
                {FOOD_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {FOOD_CATEGORY_LABELS[category]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Mobile Map / List Toggle (< 1024px) */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-1 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileView("map")}
          className={cn(
            "flex min-h-[44px] items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors",
            mobileView === "map"
              ? "bg-brand text-white"
              : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
          )}
        >
          <MapIcon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Map View
        </button>
        <button
          type="button"
          onClick={() => setMobileView("list")}
          className={cn(
            "flex min-h-[44px] items-center justify-center gap-2 rounded-md text-sm font-semibold transition-colors",
            mobileView === "list"
              ? "bg-brand text-white"
              : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
          )}
        >
          <List className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Live List ({filteredListings.length})
        </button>
      </div>

      {/* Desktop 60% Map / 40% Feed Split-Screen Workspace */}
      <div className="grid gap-4 lg:grid-cols-[3fr_2fr] lg:items-start">
        {/* 60% Interactive MapLibre GL Panel */}
        <div
          className={cn(
            "relative h-[520px] lg:sticky lg:top-4 lg:block lg:h-[calc(100vh-14rem)] lg:min-h-[540px]",
            mobileView === "map" ? "block" : "hidden",
          )}
        >
          <RescueMap
            listings={filteredListings}
            center={center}
            radiusKm={radiusKm}
            selectedListingId={selectedListing?.id ?? null}
            onSelectListing={handleSelectFromMap}
            onCenterChange={handleCenterChange}
            onRadiusChange={setRadiusKm}
          />
        </div>

        {/* 40% Scrollable Live Rescue Feed */}
        <div
          className={cn(
            "space-y-3 lg:block lg:max-h-[calc(100vh-14rem)] lg:overflow-y-auto lg:pr-1",
            mobileView === "list" ? "block" : "hidden",
          )}
        >
          {nearbyQuery.isLoading ? (
            <RescueFeedSkeleton rows={4} />
          ) : nearbyQuery.isError ? (
            <OperationalErrorState
              message={
                nearbyQuery.error instanceof Error
                  ? nearbyQuery.error.message
                  : "Unable to load nearby surplus listings."
              }
              onRetry={() => void nearbyQuery.refetch()}
            />
          ) : filteredListings.length === 0 ? (
            <ActionableEmptyState
              title="No active surplus within this radius"
              description={`No claimable food surplus matched within ${radiusKm} km of ${centerLabel}. Expand your radius to 25 km or clear active filters.`}
              actionLabel="Expand to 25 km & Reset"
              onAction={resetFilters}
            />
          ) : (
            filteredListings.map((item) => {
              const isExpiredNow =
                Boolean(expiredIds[item.id]) ||
                item.effective_status === "expired" ||
                item.remaining_ms <= 0;
              const isSelected = selectedListing?.id === item.id;
              const categoryLabel =
                FOOD_CATEGORY_LABELS[item.food_category as FoodCategory] ?? item.food_category;

              return (
                <Card
                  key={item.id}
                  ref={(node) => {
                    if (node) {
                      cardRefs.current.set(item.id, node);
                    } else {
                      cardRefs.current.delete(item.id);
                    }
                  }}
                  onClick={() => handleSelectFromFeed(item.id)}
                  className={cn(
                    "cursor-pointer overflow-hidden transition-colors",
                    isSelected ? "border-brand bg-brand-mint/25" : "hover:border-ink-secondary/40",
                  )}
                >
                  {item.image_url ? (
                    <div className="relative aspect-[16/9] w-full border-b border-border bg-subtle">
                      <Image
                        src={item.image_url}
                        alt={item.title}
                        fill
                        unoptimized
                        className="object-cover"
                      />
                    </div>
                  ) : null}

                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default" className="font-mono text-[10px] uppercase">
                            {categoryLabel}
                          </Badge>
                          <Badge variant="default" className="font-mono text-[10px] uppercase">
                            <Thermometer
                              className="h-3 w-3"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            {item.storage_type}
                          </Badge>
                          <Badge variant="brand" className="font-mono text-[10px] tabular-nums">
                            {formatDistanceKm(item.distance_km)}
                          </Badge>
                        </div>
                        <h2 className="text-sm font-semibold leading-snug tracking-tight text-ink-primary">
                          {item.title}
                        </h2>
                      </div>

                      <LiveCountdownBadge
                        safeUntil={item.safe_until}
                        onExpire={() => handleListingExpire(item.id)}
                      />
                    </div>

                    {item.donor ? (
                      <div className="flex items-center gap-1.5 text-xs text-ink-secondary">
                        <ShieldCheck
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            item.donor.verified ? "text-brand" : "text-ink-secondary",
                          )}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="font-medium text-ink-primary">
                          {item.donor.organization_name ?? item.donor.full_name}
                        </span>
                        {item.donor.verified ? (
                          <span className="font-mono text-[10px] uppercase text-brand">
                            Verified
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <p className="flex items-start gap-1.5 text-xs leading-relaxed text-ink-secondary">
                      <MapPin
                        className="mt-0.5 h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{item.pickup_address}</span>
                    </p>

                    {item.safety_notes ? (
                      <p className="rounded-md border border-border bg-subtle px-2.5 py-2 text-xs text-ink-secondary">
                        {item.safety_notes}
                      </p>
                    ) : null}

                    <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                      <div className="font-mono text-xs text-ink-primary tabular-nums">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <Package
                            className="h-3.5 w-3.5 text-ink-secondary"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {item.quantity_portions} portions
                        </span>
                        <span className="ml-2 text-ink-secondary">
                          {item.weight_kg.toFixed(1)} kg
                        </span>
                      </div>

                      {canClaimRole ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={isExpiredNow}
                          onClick={(event) => {
                            event.stopPropagation();
                            openClaimDrawer(item);
                          }}
                        >
                          {isExpiredNow ? "Expired & Locked" : "Claim Surplus"}
                        </Button>
                      ) : !isAuthenticated ? (
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Link href="/login">Sign In to Claim</Link>
                        </Button>
                      ) : (
                        <span className="font-mono text-[11px] text-ink-secondary">
                          Recipient role claims
                        </span>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>
      </div>

      {/* Mobile Slide-Up Detail Sheet when tapping a MapLibre pin (< 1024px) */}
      <AnimatePresence>
        {mobileView === "map" && mobileSheetOpen && selectedListing ? (
          <motion.div
            initial={{ y: "100%", opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: "100%", opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed inset-x-0 bottom-0 z-40 rounded-t-xl border-t border-border bg-surface p-4 shadow-lg lg:hidden"
            role="dialog"
            aria-label="Selected surplus listing details"
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border" aria-hidden="true" />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="brand" className="font-mono text-[10px] tabular-nums">
                    {formatDistanceKm(selectedListing.distance_km)}
                  </Badge>
                  <LiveCountdownBadge
                    safeUntil={selectedListing.safe_until}
                    onExpire={() => handleListingExpire(selectedListing.id)}
                  />
                </div>
                <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                  {selectedListing.title}
                </h2>
                <p className="text-xs text-ink-secondary">{selectedListing.pickup_address}</p>
              </div>
              <button
                type="button"
                onClick={() => setMobileSheetOpen(false)}
                aria-label="Close listing detail sheet"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md border border-border bg-subtle text-ink-secondary"
              >
                <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3 border-t border-border pt-3">
              <div className="font-mono text-xs text-ink-primary tabular-nums">
                <span className="font-semibold">{selectedListing.quantity_portions} portions</span>
                <span className="ml-2 text-ink-secondary">
                  ({selectedListing.weight_kg.toFixed(1)} kg)
                </span>
              </div>

              {canClaimRole ? (
                <Button
                  type="button"
                  className="min-h-[44px]"
                  disabled={
                    Boolean(expiredIds[selectedListing.id]) ||
                    selectedListing.effective_status === "expired" ||
                    selectedListing.remaining_ms <= 0
                  }
                  onClick={() => openClaimDrawer(selectedListing)}
                >
                  Claim Surplus
                </Button>
              ) : !isAuthenticated ? (
                <Button asChild className="min-h-[44px]">
                  <Link href="/login">Sign In to Claim</Link>
                </Button>
              ) : (
                <span className="font-mono text-xs text-ink-secondary">Recipient role claims</span>
              )}
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* One-Click Atomic Claim Drawer / Modal */}
      <Dialog
        open={claimTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            setClaimTarget(null);
            setClaimedResult(null);
            setClaimError(null);
          }
        }}
      >
        <DialogContent>
          {claimedResult && claimTarget ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-status-ok">
                  <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  Surplus Claim Confirmed
                </DialogTitle>
                <DialogDescription>
                  This listing is now reserved exclusively for your organization. Share the handover
                  code with your courier or donor desk.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 space-y-3 rounded-lg border border-border bg-brand-mint p-4">
                <p className="text-xs font-medium text-ink-secondary">Handover Code</p>
                <p className="font-mono text-2xl font-bold tracking-wider text-brand tabular-nums">
                  {claimedResult.handover_code}
                </p>
                <p className="font-mono text-xs text-ink-primary">
                  {claimedResult.claimed_portions} portions • {claimTarget.title}
                </p>
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setClaimTarget(null)}>
                  Continue Browsing
                </Button>
                <Button asChild>
                  <Link href="/dashboard/claims">Open Claim Tracker</Link>
                </Button>
              </DialogFooter>
            </>
          ) : claimTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>Confirm Atomic Rescue Claim</DialogTitle>
                <DialogDescription>
                  Claiming locks this surplus listing atomically so no duplicate claims can occur.
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 space-y-4">
                <div className="rounded-lg border border-border bg-subtle p-3.5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-ink-primary">{claimTarget.title}</p>
                    <LiveCountdownBadge
                      safeUntil={claimTarget.safe_until}
                      onExpire={() => handleListingExpire(claimTarget.id)}
                    />
                  </div>
                  <p className="mt-1.5 text-xs text-ink-secondary">{claimTarget.pickup_address}</p>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="claimPortions">Portions to Claim</Label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setClaimPortions(
                            Math.max(1, Math.floor(claimTarget.quantity_portions / 2)),
                          )
                        }
                        className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[11px] font-medium hover:border-brand"
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => setClaimPortions(claimTarget.quantity_portions)}
                        className="rounded border border-border bg-subtle px-2 py-0.5 font-mono text-[11px] font-medium hover:border-brand"
                      >
                        Full ({claimTarget.quantity_portions})
                      </button>
                    </div>
                  </div>
                  <Input
                    id="claimPortions"
                    type="number"
                    min={1}
                    max={claimTarget.quantity_portions}
                    value={claimPortions}
                    onChange={(event) => {
                      const next = Number.parseInt(event.target.value, 10);
                      setClaimPortions(Number.isNaN(next) ? 1 : next);
                    }}
                    className="font-mono"
                  />
                  <p className="font-mono text-xs text-brand">
                    Estimated CO2e avoided: {estimatedClaimCo2.toFixed(2)} kg
                  </p>
                </div>

                {claimError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-status-critical/40 bg-red-50 px-3 py-2.5 text-xs text-status-critical"
                  >
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <span>{claimError}</span>
                  </div>
                ) : null}
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setClaimTarget(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={
                    claimMutation.isPending ||
                    Boolean(expiredIds[claimTarget.id]) ||
                    claimPortions < 1 ||
                    claimPortions > claimTarget.quantity_portions
                  }
                  onClick={() => {
                    setClaimError(null);
                    claimMutation.mutate({
                      listingId: claimTarget.id,
                      portions: claimPortions,
                    });
                  }}
                >
                  {claimMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                      Reserving...
                    </>
                  ) : (
                    "Confirm Atomic Claim"
                  )}
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
