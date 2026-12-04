"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Thermometer,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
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
import { calculateCo2SavedKg } from "@/lib/domain/impact";
import { cn } from "@/lib/utils";
import {
  FOOD_CATEGORIES,
  FOOD_CATEGORY_LABELS,
  STORAGE_TYPE_LABELS,
  STORAGE_TYPES,
  type FoodCategory,
} from "@/lib/validators/listing";
import type { EnrichedSurplusListing } from "@/services/listings";
import type { ClaimRow, UserRole } from "@/types/database";

interface LiveRescueFeedProps {
  userRole: UserRole;
}

export function LiveRescueFeed({ userRole }: LiveRescueFeedProps) {
  const queryClient = useQueryClient();
  const [urgencyFilter, setUrgencyFilter] = useState<string>("all");
  const [storageFilter, setStorageFilter] = useState<string>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [expiredIds, setExpiredIds] = useState<Record<string, true>>({});

  // Claim modal state
  const [claimTarget, setClaimTarget] = useState<EnrichedSurplusListing | null>(null);
  const [claimPortions, setClaimPortions] = useState<number>(1);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimedResult, setClaimedResult] = useState<ClaimRow | null>(null);

  const canClaimRole = userRole === "recipient" || userRole === "admin";

  const queryString = useMemo(() => {
    const params = new URLSearchParams();
    if (urgencyFilter !== "all") params.set("urgency", urgencyFilter);
    if (storageFilter !== "all") params.set("storage_type", storageFilter);
    if (categoryFilter !== "all") params.set("food_category", categoryFilter);
    params.set("limit", "60");
    return params.toString();
  }, [urgencyFilter, storageFilter, categoryFilter]);

  const feedQuery = useQuery({
    queryKey: ["listings", "feed", urgencyFilter, storageFilter, categoryFilter],
    queryFn: async () => {
      const response = await fetch(`/api/listings?${queryString}`);
      const json = (await response.json()) as {
        listings?: EnrichedSurplusListing[];
        error?: { message?: string };
      };
      if (!response.ok || !json.listings) {
        throw new Error(json.error?.message ?? "Unable to load live rescue feed.");
      }
      return json.listings;
    },
    refetchInterval: 30_000,
  });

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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["listings"] }),
        queryClient.invalidateQueries({ queryKey: ["claims"] }),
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

  function openClaimDrawer(listing: EnrichedSurplusListing) {
    setClaimTarget(listing);
    setClaimPortions(listing.quantity_portions);
    setClaimError(null);
    setClaimedResult(null);
  }

  function resetFilters() {
    setUrgencyFilter("all");
    setStorageFilter("all");
    setCategoryFilter("all");
  }

  const estimatedClaimCo2 = claimTarget
    ? calculateCo2SavedKg(
        (claimTarget.weight_kg * Math.min(claimPortions, claimTarget.quantity_portions)) /
          Math.max(claimTarget.quantity_portions, 1),
        claimTarget.food_category,
      )
    : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            Real-Time Surplus Redistribution
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            Live Rescue Feed
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Filter active surplus by shelf-life urgency, storage tier, and category. Expired items
            lock automatically.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void feedQuery.refetch()}
            disabled={feedQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", feedQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Refresh Feed
          </Button>
          {canClaimRole ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/claims">
                <ClipboardCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                My Claims
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="urgencyFilter" className="text-xs text-ink-secondary">
              Urgency Tier
            </Label>
            <Select value={urgencyFilter} onValueChange={setUrgencyFilter}>
              <SelectTrigger id="urgencyFilter">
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

          <div className="space-y-1.5">
            <Label htmlFor="storageFilter" className="text-xs text-ink-secondary">
              Storage Type
            </Label>
            <Select value={storageFilter} onValueChange={setStorageFilter}>
              <SelectTrigger id="storageFilter">
                <SelectValue placeholder="All storage types" />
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

          <div className="space-y-1.5">
            <Label htmlFor="categoryFilter" className="text-xs text-ink-secondary">
              Food Category
            </Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger id="categoryFilter">
                <SelectValue placeholder="All categories" />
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

      {feedQuery.isLoading ? (
        <RescueFeedSkeleton rows={4} />
      ) : feedQuery.isError ? (
        <OperationalErrorState
          message={
            feedQuery.error instanceof Error
              ? feedQuery.error.message
              : "Unable to load live rescue listings."
          }
          onRetry={() => void feedQuery.refetch()}
        />
      ) : (feedQuery.data ?? []).length === 0 ? (
        <ActionableEmptyState
          title="No matching active surplus listings"
          description="Try clearing your urgency or storage filters, or check back shortly as local kitchens post new surplus."
          actionLabel="Reset Filters"
          onAction={resetFilters}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {(feedQuery.data ?? []).map((item) => {
            const isExpiredNow =
              Boolean(expiredIds[item.id]) ||
              item.effective_status === "expired" ||
              item.remaining_ms <= 0;
            const categoryLabel =
              FOOD_CATEGORY_LABELS[item.food_category as FoodCategory] ?? item.food_category;

            return (
              <Card key={item.id} className="flex flex-col overflow-hidden">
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

                <CardContent className="flex flex-1 flex-col justify-between gap-4 p-5">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="space-y-1">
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
                        </div>
                        <h2 className="text-base font-semibold tracking-tight text-ink-primary">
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
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span>{item.pickup_address}</span>
                    </p>

                    {item.safety_notes ? (
                      <p className="rounded-md border border-border bg-subtle px-3 py-2 text-xs text-ink-secondary">
                        {item.safety_notes}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                    <div className="font-mono text-xs text-ink-primary">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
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
                        onClick={() => openClaimDrawer(item)}
                      >
                        {isExpiredNow ? "Expired & Locked" : "Claim Surplus"}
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
          })}
        </div>
      )}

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
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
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
