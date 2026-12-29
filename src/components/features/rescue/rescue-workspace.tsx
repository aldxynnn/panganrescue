"use client";

import {
  keepPreviousData,
  onlineManager,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { MealPhoto } from "@/components/features/brand/meal-photo";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  LayoutGrid,
  SlidersHorizontal,
  Plus,
  Minus,
  ArrowUpRight,
  Clock,
  Loader2,
  Map as MapIcon,
  MapPin,
  Radio,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import dynamic from "next/dynamic";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { UrgentSurplusAlertControl } from "@/components/features/alerts/urgent-surplus-alert-control";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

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
  CORRIDOR_PRESETS,
  RADIUS_OPTIONS_KM,
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  formatDistanceKm,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import { buildHaversineRouteEta, type RouteEtaResult } from "@/lib/domain/route-eta";
import { interpolateMessage, useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import { FOOD_CATEGORIES, STORAGE_TYPES } from "@/lib/validators/listing";
import type { NearbySurplusListing } from "@/services/matching";
import type { ClaimRow, UserRole } from "@/types/database";

const RescueMap = dynamic(
  () => import("@/components/features/map/rescue-map").then((mod) => mod.RescueMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="flex h-full min-h-[420px] w-full flex-col justify-between rounded-lg border border-border bg-subtle p-4"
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
  initialListings?: NearbySurplusListing[];
  initialSource?: "supabase" | "demo";
  initialNowIso?: string;
  initialPickup?: GeoCoordinate | null;
}

export function RescueWorkspace({
  mode,
  userRole,
  initialListings,
  initialSource = "demo",
  initialNowIso,
  initialPickup,
}: RescueWorkspaceProps) {
  const { dict, locale } = useI18n();
  const id = locale === "id";
  const params = useSearchParams();
  const preset =
    CORRIDOR_PRESETS.find((c) => c.id === params.get("city")) ?? DEFAULT_SEARCH_COORDINATES;
  const [showFilters, setShowFilters] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(() => params.get("listing"));
  const queryClient = useQueryClient();
  const { status: realtimeStatus } = useRealtimeListings();

  const [center, setCenter] = useState<GeoCoordinate>({
    latitude: initialPickup?.latitude ?? preset.latitude,
    longitude: initialPickup?.longitude ?? preset.longitude,
  });
  const [centerLabel, setCenterLabel] = useState<string>(
    initialPickup ? (id ? "Titik jemput" : "Pickup point") : preset.label,
  );
  const [radiusKm, setRadiusKm] = useState<number>(
    RADIUS_OPTIONS_KM.find((n) => n === Number(params.get("radius"))) ?? DEFAULT_RADIUS_KM,
  );
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [storageFilter, setStorageFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [selectedListingId, setSelectedListingId] = useState<string | null>(
    () => params.get("listing") ?? initialListings?.[0]?.id ?? null,
  );
  const [ready, setReady] = useState(false);
  const [mobileView, setMobileView] = useState<"map" | "list">("list");
  const [expiredIds, setExpiredIds] = useState<Record<string, true>>({});

  // Claim modal state
  const [claimTarget, setClaimTarget] = useState<NearbySurplusListing | null>(null);
  const [claimPortions, setClaimPortions] = useState<number>(1);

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
    if (mode === "dashboard") params.set("strictLive", "true");
    return params.toString();
  }, [center.latitude, center.longitude, radiusKm, storageFilter, categoryFilter, mode]);

  const isDefaultQuery =
    center.latitude === DEFAULT_SEARCH_COORDINATES.latitude &&
    center.longitude === DEFAULT_SEARCH_COORDINATES.longitude &&
    radiusKm === DEFAULT_RADIUS_KM &&
    storageFilter === "all" &&
    categoryFilter === "all";

  const nearbyQuery = useQuery({
    queryKey: [
      "listings",
      "nearby",
      mode,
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
        throw new Error(json.error?.message ?? dict.rescue.loadErrorFallback);
      }
      return {
        listings: json.listings,
        source: json.source ?? "demo",
      };
    },
    ...(isDefaultQuery && initialListings !== undefined
      ? {
          initialData: {
            listings: initialListings,
            source: initialSource,
          },
          staleTime: 15_000,
        }
      : {}),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });

  const showFeedSkeleton =
    nearbyQuery.isPlaceholderData || (nearbyQuery.isPending && !nearbyQuery.data);

  const filteredListings = useMemo(() => {
    const all = nearbyQuery.isPlaceholderData ? [] : (nearbyQuery.data?.listings ?? []);
    return all.filter((item) => {
      if (urgencyFilter !== "all" && item.visual_urgency !== urgencyFilter) {
        return false;
      }
      if (storageFilter !== "all" && item.storage_type !== storageFilter) {
        return false;
      }
      if (categoryFilter !== "all" && item.food_category !== categoryFilter) {
        return false;
      }
      return true;
    });
  }, [
    nearbyQuery.isPlaceholderData,
    nearbyQuery.data?.listings,
    urgencyFilter,
    storageFilter,
    categoryFilter,
  ]);

  const selectedListing = useMemo(
    () =>
      filteredListings.find((item) => item.id === selectedListingId) ?? filteredListings[0] ?? null,
    [filteredListings, selectedListingId],
  );

  const centeredOnPickup =
    !!initialPickup &&
    initialPickup.latitude === center.latitude &&
    initialPickup.longitude === center.longitude;
  const selectedRouteQuery = useQuery({
    queryKey: [
      "route-eta",
      "rescue-map",
      center.latitude.toFixed(4),
      center.longitude.toFixed(4),
      selectedListing?.latitude?.toFixed(4) ?? "none",
      selectedListing?.longitude?.toFixed(4) ?? "none",
    ],
    enabled:
      mobileView === "map" &&
      selectedListing !== null &&
      !(centeredOnPickup && selectedListing.id === params.get("listing")) &&
      selectedListing.latitude !== null &&
      selectedListing.longitude !== null,
    queryFn: async (): Promise<RouteEtaResult | null> => {
      if (
        !selectedListing ||
        selectedListing.latitude === null ||
        selectedListing.longitude === null
      ) {
        return null;
      }
      const dest: GeoCoordinate = {
        latitude: selectedListing.latitude,
        longitude: selectedListing.longitude,
      };
      try {
        const params = new URLSearchParams({
          originLat: String(center.latitude),
          originLng: String(center.longitude),
          destLat: String(dest.latitude),
          destLng: String(dest.longitude),
        });
        const response = await fetch(`/api/route-eta?${params.toString()}`);
        if (!response.ok) {
          return buildHaversineRouteEta(center, dest);
        }
        const json = (await response.json()) as { route?: RouteEtaResult };
        return json.route ?? buildHaversineRouteEta(center, dest);
      } catch {
        return buildHaversineRouteEta(center, dest);
      }
    },
    staleTime: 60_000,
    retry: 0,
  });

  // Keep selected listing valid as filters change
  useEffect(() => {
    if (filteredListings.length === 0) {
      setSelectedListingId(null);

      return;
    }
    if (!selectedListingId || !filteredListings.some((item) => item.id === selectedListingId)) {
      setSelectedListingId(filteredListings[0]!.id);
    }
  }, [filteredListings, selectedListingId]);

  const [online, setOnline] = useState(true);
  useEffect(() => {
    setReady(true);
    setOnline(navigator.onLine);
    return onlineManager.subscribe(setOnline);
  }, []);

  const claimMutation = useMutation({
    // Never queue a time-sensitive claim to send automatically on reconnect.
    networkMode: "always",
    mutationFn: async (payload: { listingId: string; portions: number }) => {
      const response = await fetch("/api/claims", {
        signal: AbortSignal.timeout?.(20_000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (response.status === 404 || response.status === 409) {
        throw new Error(
          id
            ? "Makanan ini sudah tidak tersedia. Silakan pilih makanan lain."
            : "This offer is no longer available. Choose another meal.",
        );
      }
      if (!response.ok) throw new Error(dict.rescue.claimErrorFallback);
      const { claim } = (await response.json()) as { claim?: ClaimRow };
      if (!claim) throw new Error(dict.rescue.claimErrorFallback);
      return claim;
    },
    // A lost response may still mean a successful reservation. Refresh before retrying.
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["listings"] });
      void queryClient.invalidateQueries({ queryKey: ["claims"] });
      void queryClient.invalidateQueries({ queryKey: ["impact"] });
    },
  });
  const claimedResult = claimMutation.data;

  const handleListingExpire = useCallback((listingId: string) => {
    setExpiredIds((prev) => {
      if (prev[listingId]) return prev;
      return { ...prev, [listingId]: true };
    });
  }, []);

  const handleSelectFromMap = useCallback((listingId: string) => {
    setSelectedListingId(listingId);
    if (window.matchMedia("(max-width: 1023px)").matches) {
      setDetailId(listingId);
      return;
    }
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
    setDetailId(null);
    setClaimTarget(listing);
    setClaimPortions(listing.quantity_portions);
    claimMutation.reset();
  }

  function resetFilters() {
    setUrgencyFilter("all");
    setStorageFilter("all");
    setCategoryFilter("all");
    setRadiusKm(25);
  }

  const validAmount =
    !!claimTarget &&
    Number.isInteger(claimPortions) &&
    claimPortions >= 1 &&
    claimPortions <= claimTarget.quantity_portions;
  const estimatedClaimCo2 =
    validAmount && claimTarget
      ? calculateCo2SavedKg(
          (claimTarget.weight_kg * claimPortions) / claimTarget.quantity_portions,
          claimTarget.food_category,
        )
      : 0;

  const dataSource = nearbyQuery.data?.source ?? "demo";

  const detail = filteredListings.find((item) => item.id === detailId);
  const city =
    CORRIDOR_PRESETS.find((c) => c.latitude === center.latitude && c.longitude === center.longitude)
      ?.id ?? "custom";
  const activeFilters = [urgencyFilter, storageFilter, categoryFilter].filter(
    (value) => value !== "all",
  ).length;
  const illustration = id ? "Ilustrasi" : "Illustration";
  const zonedDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" });
  const now = new Date(initialNowIso ?? Date.now());
  const deadline = (date: string) =>
    new Intl.DateTimeFormat(id ? "id-ID" : "en-GB", {
      ...(zonedDay.format(now) !== zonedDay.format(new Date(date))
        ? { day: "numeric", month: "short" }
        : {}),
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(new Date(date)) + " WIB";
  return (
    <div className="pr-market">
      <div className="pr-market-head">
        <h1 className="pr-title">
          {id ? "Meja" : "Sharing"} <em>{id ? "berbagi." : "table."}</em>
          <span aria-hidden="true" className="pr-rays" />
        </h1>
        <div className="flex items-center gap-2">
          <div className="pr-city">
            <MapPin size={17} />
            <select
              aria-label={id ? "Lokasi pencarian" : "Search location"}
              value={city}
              onChange={(e) => {
                const c = CORRIDOR_PRESETS.find((c) => c.id === e.target.value);
                if (c)
                  handleCenterChange({ latitude: c.latitude, longitude: c.longitude }, c.label);
              }}
            >
              {city === "custom" && <option value="custom">{centerLabel}</option>}
              {CORRIDOR_PRESETS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <Button
            variant="outline"
            size="icon"
            aria-label={dict.rescue.syncFeed}
            onClick={() => void nearbyQuery.refetch()}
            disabled={nearbyQuery.isFetching}
          >
            <RefreshCw size={16} className={cn(nearbyQuery.isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>
      <div className="pr-market-tools">
        <div className="pr-tabs">
          <button
            aria-pressed={radiusKm === DEFAULT_RADIUS_KM && !activeFilters}
            onClick={() => {
              resetFilters();
              setRadiusKm(DEFAULT_RADIUS_KM);
            }}
          >
            {id ? "Semua" : "All"}
          </button>
          <button
            aria-pressed={radiusKm === 3}
            onClick={() => setRadiusKm(radiusKm === 3 ? DEFAULT_RADIUS_KM : 3)}
          >
            ≤ 3 km
          </button>
          <button
            aria-expanded={showFilters}
            aria-controls="meal-filters"
            onClick={() => setShowFilters(!showFilters)}
          >
            <SlidersHorizontal size={15} /> Filter{activeFilters ? " (" + activeFilters + ")" : ""}
          </button>
        </div>
        <div
          className="pr-switch"
          role="group"
          aria-label={dict.rescue.viewSwitchAria}
          data-testid="mobile-view-toggle"
        >
          <button
            disabled={!ready}
            aria-pressed={mobileView === "list"}
            onClick={() => setMobileView("list")}
          >
            <LayoutGrid size={16} />
            {id ? "Daftar" : "List"}
          </button>
          <button
            disabled={!ready}
            aria-pressed={mobileView === "map"}
            onClick={() => setMobileView("map")}
          >
            <MapIcon size={16} />
            {dict.rescue.mapView}
          </button>
        </div>
      </div>
      <div
        hidden={!showFilters}
        id="meal-filters"
        className="mb-4 rounded-lg border border-border bg-surface overflow-hidden"
      >
        {mobileView === "list" && (
          <div className="flex gap-2 p-4 items-center flex-wrap">
            <span className="text-sm">Radius</span>
            {RADIUS_OPTIONS_KM.map((n) => (
              <button
                key={n}
                className="pr-choice"
                aria-pressed={radiusKm === n}
                onClick={() => setRadiusKm(n)}
              >
                {n} km
              </button>
            ))}
          </div>
        )}

        <div className="grid min-w-0 gap-3 p-3.5 sm:grid-cols-3 sm:px-4">
          <div className="min-w-0 space-y-1">
            <Label htmlFor="rescueUrgencyFilter" className="text-xs text-ink-secondary">
              {dict.rescue.urgencyLabel}
            </Label>
            <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
              <SelectTrigger id="rescueUrgencyFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.rescue.urgencyAll} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.rescue.urgencyAll}</SelectItem>
                <SelectItem value="critical">{dict.rescue.urgencyCritical}</SelectItem>
                <SelectItem value="urgent">{dict.rescue.urgencyUrgent}</SelectItem>
                <SelectItem value="ok">{dict.rescue.urgencyOk}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="rescueStorageFilter" className="text-xs text-ink-secondary">
              {dict.rescue.storageLabel}
            </Label>
            <Select value={storageFilter} onValueChange={setStorageFilter}>
              <SelectTrigger id="rescueStorageFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.rescue.storageAll} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.rescue.storageAll}</SelectItem>
                {STORAGE_TYPES.map((storage) => (
                  <SelectItem key={storage} value={storage}>
                    {dict.common.storageTypes[storage]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="min-w-0 space-y-1">
            <Label htmlFor="rescueCategoryFilter" className="text-xs text-ink-secondary">
              {dict.rescue.categoryLabel}
            </Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="rescueCategoryFilter" className="w-full min-w-0">
                <SelectValue placeholder={dict.rescue.categoryAll} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{dict.rescue.categoryAll}</SelectItem>
                {FOOD_CATEGORIES.map((category) => (
                  <SelectItem key={category} value={category}>
                    {dict.common.foodCategories[category]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
      <UrgentSurplusAlertControl
        center={center}
        radiusKm={radiusKm}
        onSelectListingId={setDetailId}
        className={showFilters ? "mb-4" : "hidden"}
        rescueHref={mode === "dashboard" ? "/dashboard/rescue" : "/rescue"}
      />{" "}
      <div className="pr-feed-info">
        <span>
          {interpolateMessage(dict.rescue.subtitleTemplate, {
            radius: radiusKm,
            center: centerLabel,
          })}
        </span>
        <Badge
          variant={dataSource === "supabase" && realtimeStatus === "subscribed" ? "ok" : "default"}
        >
          <Radio size={13} />
          {dataSource === "demo"
            ? dict.rescue.demoData
            : realtimeStatus === "subscribed"
              ? dict.rescue.realtimeLive
              : dict.rescue.pollingSync}
        </Badge>
        {canClaimRole && (
          <Link href="/dashboard/claims" className="underline">
            {dict.rescue.myClaims}
          </Link>
        )}
      </div>
      {nearbyQuery.isError && nearbyQuery.data && (
        <p role="alert" className="text-sm text-status-criticalInk">
          {dict.rescue.loadErrorFallback}
        </p>
      )}
      {detailId && !detail && !nearbyQuery.isFetching && (
        <p role="status" className="text-sm mb-4">
          {id
            ? "Pilihan ini sudah tidak tersedia di area pencarian."
            : "This item is no longer available in your search area."}{" "}
          <button className="underline" onClick={() => setDetailId(null)}>
            {dict.common.cancel}
          </button>
        </p>
      )}
      <div className={cn(mobileView === "map" && "pr-map-mode")}>
        {mobileView === "map" && (
          <div className="pr-map-box">
            <RescueMap
              listings={filteredListings}
              center={center}
              radiusKm={radiusKm}
              selectedListingId={selectedListing?.id ?? null}
              onSelectListing={handleSelectFromMap}
              onCenterChange={handleCenterChange}
              onRadiusChange={setRadiusKm}
              routeOverlay={selectedRouteQuery.data ?? null}
            />
          </div>
        )}
        <div className={cn("pr-meals", !filteredListings.length && "is-empty")}>
          {showFeedSkeleton ? (
            <RescueFeedSkeleton rows={4} />
          ) : nearbyQuery.isError && !nearbyQuery.data ? (
            <OperationalErrorState
              message={
                nearbyQuery.error instanceof Error
                  ? nearbyQuery.error.message
                  : dict.rescue.loadErrorFallback
              }
              onRetry={() => void nearbyQuery.refetch()}
            />
          ) : filteredListings.length === 0 ? (
            <ActionableEmptyState
              title={dict.rescue.emptyTitle}
              description={interpolateMessage(dict.rescue.emptyDescriptionTemplate, {
                radius: radiusKm,
                center: centerLabel,
              })}
              actionLabel={dict.rescue.emptyAction}
              onAction={resetFilters}
            />
          ) : (
            filteredListings.map((item) => {
              const isExpiredNow =
                Boolean(expiredIds[item.id]) ||
                item.effective_status === "expired" ||
                item.remaining_ms <= 0;

              return (
                <div
                  key={item.id}
                  ref={(node) => {
                    if (node) cardRefs.current.set(item.id, node);
                    else cardRefs.current.delete(item.id);
                  }}
                  className="pr-meal"
                  data-active={item.id === selectedListingId}
                >
                  <div className="pr-food">
                    <div className="pr-crop">
                      <MealPhoto meal={item} illustration={illustration} />
                    </div>
                    <div className="pr-stamp" data-long={item.quantity_portions >= 100}>
                      <b>{item.quantity_portions}</b>
                      {dict.common.portionsUnit}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <h2>
                      <button
                        onClick={() => {
                          handleSelectFromFeed(item.id);
                          setDetailId(item.id);
                        }}
                      >
                        {item.title}
                      </button>
                    </h2>
                    <p className="truncate text-ink-secondary">
                      {centeredOnPickup && item.id === params.get("listing")
                        ? id
                          ? "Titik jemput"
                          : "Pickup point"
                        : formatDistanceKm(item.distance_km)}{" "}
                      · {item.donor?.organization_name || item.pickup_address}
                    </p>
                    <p
                      className={cn(
                        "flex items-center gap-1 font-medium",
                        item.visual_urgency === "critical" && "text-status-criticalInk",
                      )}
                    >
                      <Clock size={14} className="shrink-0" />
                      {isExpiredNow ? dict.rescue.expiredLocked : deadline(item.safe_until)}
                    </p>
                    <div className="mt-2">
                      <LiveCountdownBadge
                        showTierLabel={false}
                        safeUntil={item.safe_until}
                        initialNowIso={initialNowIso}
                        onExpire={() => handleListingExpire(item.id)}
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      <Dialog
        open={Boolean(detail)}
        onOpenChange={(open) => {
          if (!open) setDetailId(null);
        }}
      >
        {detail && (
          <DialogContent className="pr-detail">
            <DialogHeader>
              <DialogTitle className="text-xl">{detail.title}</DialogTitle>
              <DialogDescription>
                {dict.common.foodCategories[
                  detail.food_category as keyof typeof dict.common.foodCategories
                ] ?? detail.food_category}{" "}
                · {detail.quantity_portions} {dict.common.portionsUnit} · {detail.weight_kg} kg
              </DialogDescription>
            </DialogHeader>
            <div className="pr-featured pr-food">
              <div className="pr-crop">
                <MealPhoto meal={detail} illustration={illustration} sizes="460px" />
              </div>
              <div className="pr-stamp" data-long={detail.quantity_portions >= 100}>
                <b>{detail.quantity_portions}</b>
                {dict.common.portionsUnit}
              </div>
            </div>
            <div className="space-y-3 text-sm">
              <div className="flex items-center gap-2 flex-wrap">
                <LiveCountdownBadge
                  safeUntil={detail.safe_until}
                  onExpire={() => handleListingExpire(detail.id)}
                />
                {id ? "Batas konsumsi" : "Consume by"} {deadline(detail.safe_until)}
              </div>
              {detail.donor && (
                <p className="flex items-center gap-1 font-semibold">
                  {detail.donor.verified && <ShieldCheck size={16} className="text-brand" />}
                  {detail.donor.organization_name ?? detail.donor.full_name}
                </p>
              )}
              <p>
                {detail.pickup_address}
                {centeredOnPickup && detail.id === params.get("listing")
                  ? null
                  : " · " + formatDistanceKm(detail.distance_km)}
              </p>
              <div className="rounded-md bg-subtle p-3">
                <b>{dict.common.storageTypes[detail.storage_type]}</b>
                {detail.safety_notes && <p className="mt-1">{detail.safety_notes}</p>}
              </div>
            </div>
            <DialogFooter>
              <Button
                variant="outline"
                onClick={() => {
                  setMobileView("map");
                  setSelectedListingId(detail.id);
                  setDetailId(null);
                  requestAnimationFrame(() =>
                    document.querySelector(".pr-map-box")?.scrollIntoView({ block: "nearest" }),
                  );
                }}
              >
                <MapPin size={16} />
                {dict.rescue.mapView}
              </Button>
              {canClaimRole && dataSource === "supabase" ? (
                <Button
                  disabled={
                    !!expiredIds[detail.id] ||
                    detail.remaining_ms <= 0 ||
                    detail.effective_status === "expired"
                  }
                  onClick={() => openClaimDrawer(detail)}
                >
                  {expiredIds[detail.id] ? dict.rescue.expiredLocked : dict.rescue.claimSurplus}
                  <ArrowUpRight size={16} />
                </Button>
              ) : !isAuthenticated && dataSource === "supabase" ? (
                <Button asChild>
                  <Link
                    href={
                      "/login?" +
                      new URLSearchParams({ city, listing: detail.id, radius: String(radiusKm) })
                    }
                  >
                    {dict.rescue.signInToClaim}
                  </Link>
                </Button>
              ) : (
                <span className="text-sm self-center">
                  {dataSource === "demo"
                    ? id
                      ? "Ini contoh penawaran. Makanan ini tidak bisa diklaim."
                      : "This is a sample offer. It cannot be claimed."
                    : dict.rescue.recipientOnlyHint}
                </span>
              )}
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
      {/* One-Click Atomic Claim Drawer / Modal */}
      <Dialog
        open={claimTarget !== null}
        onOpenChange={(open) => {
          if (!open && !claimMutation.isPending) {
            setClaimTarget(null);
            claimMutation.reset();
          }
        }}
      >
        <DialogContent className="pr-confirm" closeDisabled={claimMutation.isPending}>
          {claimedResult && claimTarget ? (
            <>
              <DialogHeader>
                <DialogTitle aria-live="polite" className="flex items-center gap-2 text-status-ok">
                  <CheckCircle2
                    className="pr-confirm-check h-7 w-7 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {dict.rescue.claimConfirmedTitle}
                </DialogTitle>
                <DialogDescription>{dict.rescue.claimConfirmedDesc}</DialogDescription>
              </DialogHeader>

              <div className="mt-4 space-y-3 rounded-lg border border-border bg-brand-mint p-4">
                <p className="text-xs font-medium text-ink-secondary">
                  {dict.rescue.handoverCodeLabel}
                </p>
                <p className="font-mono text-2xl font-bold tracking-wider text-brand tabular-nums">
                  {claimedResult.handover_code}
                </p>
                <p className="font-mono text-xs text-ink-primary">
                  {claimedResult.claimed_portions} {dict.common.portionsUnit} • {claimTarget.title}
                </p>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={claimMutation.isPending}
                  onClick={() => setClaimTarget(null)}
                >
                  {dict.rescue.continueBrowsing}
                </Button>
                <Button asChild>
                  <Link href="/dashboard/claims">{dict.rescue.openClaimTracker}</Link>
                </Button>
              </DialogFooter>
            </>
          ) : claimTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>{dict.rescue.claimDialogTitle}</DialogTitle>
                <DialogDescription>{dict.rescue.claimDialogDesc}</DialogDescription>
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

                <fieldset
                  className="min-w-0 space-y-2"
                  disabled={
                    claimMutation.isPending || claimMutation.isError || !!expiredIds[claimTarget.id]
                  }
                  aria-busy={claimMutation.isPending}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="claimPortions">{dict.rescue.portionsToClaim}</Label>
                    <div className="flex gap-1.5">
                      {claimTarget.quantity_portions > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setClaimPortions(
                              Math.max(1, Math.floor(claimTarget.quantity_portions / 2)),
                            )
                          }
                          className="rounded-sm border border-border bg-subtle px-2 py-1 font-mono text-xs font-medium hover:border-brand"
                        >
                          {claimTarget.quantity_portions % 2 === 0
                            ? "50%"
                            : Math.floor(claimTarget.quantity_portions / 2) +
                              " " +
                              dict.common.portionsUnit}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setClaimPortions(claimTarget.quantity_portions)}
                        className="rounded-sm border border-border bg-subtle px-2 py-1 font-mono text-xs font-medium hover:border-brand"
                      >
                        {dict.rescue.fullOption} ({claimTarget.quantity_portions})
                      </button>
                    </div>
                  </div>
                  <div className="pr-qty">
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={id ? "Kurangi porsi" : "Remove a portion"}
                      onClick={() => setClaimPortions(Math.max(1, claimPortions - 1))}
                      disabled={claimPortions <= 1}
                    >
                      <Minus size={18} />
                    </Button>
                    <Input
                      inputMode="numeric"
                      id="claimPortions"
                      aria-invalid={!validAmount}
                      aria-describedby="portion-summary"
                      type="number"
                      min={1}
                      max={claimTarget.quantity_portions}
                      value={claimPortions || ""}
                      onChange={(event) => {
                        const next = Number(event.target.value);
                        setClaimPortions(Number.isFinite(next) ? next : 0);
                      }}
                      className="font-mono"
                    />
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={id ? "Tambah porsi" : "Add a portion"}
                      onClick={() =>
                        setClaimPortions(Math.min(claimTarget.quantity_portions, claimPortions + 1))
                      }
                      disabled={claimPortions >= claimTarget.quantity_portions}
                    >
                      <Plus size={18} />
                    </Button>
                  </div>

                  <div
                    id="portion-summary"
                    className="text-sm"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {validAmount ? (
                      <>
                        <div className="pr-portion-meter" aria-hidden="true">
                          <span
                            style={{
                              width: (claimPortions / claimTarget.quantity_portions) * 100 + "%",
                            }}
                          />
                        </div>
                        <div className="flex justify-between gap-2 font-semibold tabular-nums">
                          <span>
                            {claimPortions} {id ? "diambil" : "selected"}
                          </span>
                          <span>
                            {claimTarget.quantity_portions - claimPortions}{" "}
                            {id ? "tersisa" : "left"}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-secondary">
                          {interpolateMessage(dict.rescue.estimatedCo2Template, {
                            kg: estimatedClaimCo2.toFixed(2),
                          })}
                        </p>
                      </>
                    ) : (
                      <p className="text-status-criticalInk">
                        {id
                          ? "Masukkan jumlah porsi bulat antara 1 dan "
                          : "Enter a whole number from 1 to "}
                        {claimTarget.quantity_portions}.
                      </p>
                    )}
                  </div>
                </fieldset>

                {!online && !claimMutation.isPending && !claimMutation.isError && (
                  <p role="status" className="text-sm font-medium text-ink-primary">
                    {id
                      ? "Kamu sedang offline. Konfirmasi klaim setelah terhubung kembali."
                      : "You’re offline. Confirm your claim when you’re back online."}
                  </p>
                )}

                {claimMutation.isError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-md border border-status-critical/40 bg-status-criticalTint px-3 py-2.5 text-sm text-status-criticalInk"
                  >
                    <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <span>
                      {claimMutation.error instanceof TypeError ||
                      claimMutation.error instanceof SyntaxError ||
                      claimMutation.error.name === "TimeoutError"
                        ? id
                          ? "Status klaim belum bisa dipastikan. Cek Klaim Saya sebelum mencoba lagi."
                          : "We could not confirm this request. Check My claims before trying again."
                        : claimMutation.error.message}
                    </span>
                  </div>
                )}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={claimMutation.isPending}
                  onClick={() => setClaimTarget(null)}
                >
                  {claimMutation.isError ? dict.rescue.continueBrowsing : dict.common.cancel}
                </Button>
                {claimMutation.isError ? (
                  <Button asChild>
                    <Link href="/dashboard/claims">{dict.rescue.openClaimTracker}</Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    disabled={
                      !online ||
                      !validAmount ||
                      claimMutation.isPending ||
                      Boolean(expiredIds[claimTarget.id])
                    }
                    onClick={() => {
                      claimMutation.mutate({
                        listingId: claimTarget.id,
                        portions: claimPortions,
                      });
                    }}
                  >
                    {claimMutation.isPending ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {dict.rescue.reserving}
                      </>
                    ) : !validAmount ? (
                      dict.rescue.confirmAtomicClaim
                    ) : (
                      dict.rescue.confirmAtomicClaim +
                      " · " +
                      claimPortions +
                      " " +
                      dict.common.portionsUnit
                    )}
                  </Button>
                )}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
