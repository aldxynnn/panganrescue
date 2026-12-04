"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Ban, MapPin, Package, PlusCircle, QrCode, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { HandoverQrCard } from "@/components/features/qr/handover-qr-card";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { FoodCategory } from "@/lib/validators/listing";
import type { EnrichedSurplusListing } from "@/services/listings";

type DonorFilterTab = "all" | "active" | "claimed" | "delivered" | "closed";

function getStatusBadgeVariant(status: EnrichedSurplusListing["effective_status"]) {
  switch (status) {
    case "available":
    case "delivered":
      return "ok" as const;
    case "urgent":
      return "urgent" as const;
    case "claimed":
    case "picked_up":
      return "brand" as const;
    case "expired":
    case "cancelled":
    default:
      return "expired" as const;
  }
}

export function DonorListingsView() {
  const { dict } = useI18n();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DonorFilterTab>("all");
  const [selectedQrListing, setSelectedQrListing] = useState<EnrichedSurplusListing | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filterTabs: readonly { id: DonorFilterTab; label: string }[] = [
    { id: "all", label: dict.donor.tabs.all },
    { id: "active", label: dict.donor.tabs.active },
    { id: "claimed", label: dict.donor.tabs.claimed },
    { id: "delivered", label: dict.donor.tabs.delivered },
    { id: "closed", label: dict.donor.tabs.closed },
  ];

  const listingsQuery = useQuery({
    queryKey: ["listings", "mine"],
    queryFn: async () => {
      const response = await fetch("/api/listings?mine=true&include_expired=true&limit=100");
      const json = (await response.json()) as {
        listings?: EnrichedSurplusListing[];
        error?: { message?: string };
      };
      if (!response.ok || !json.listings) {
        throw new Error(json.error?.message ?? dict.donor.loadErrorFallback);
      }
      return json.listings;
    },
  });

  const cancelListingMutation = useMutation({
    mutationFn: async (listingId: string) => {
      const response = await fetch(`/api/listings/${listingId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "cancelled" }),
      });
      const json = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) {
        throw new Error(json.error?.message ?? dict.donor.cancelErrorFallback);
      }
      return json;
    },
    onSuccess: async () => {
      setActionError(null);
      await queryClient.invalidateQueries({ queryKey: ["listings"] });
    },
    onError: (err: Error) => {
      setActionError(err.message);
    },
  });

  const filteredListings = useMemo(() => {
    const items = listingsQuery.data ?? [];
    switch (activeTab) {
      case "active":
        return items.filter(
          (item) => item.effective_status === "available" || item.effective_status === "urgent",
        );
      case "claimed":
        return items.filter(
          (item) => item.effective_status === "claimed" || item.effective_status === "picked_up",
        );
      case "delivered":
        return items.filter((item) => item.effective_status === "delivered");
      case "closed":
        return items.filter(
          (item) => item.effective_status === "expired" || item.effective_status === "cancelled",
        );
      case "all":
      default:
        return items;
    }
  }, [activeTab, listingsQuery.data]);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.donor.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.donor.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.donor.subtitle}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void listingsQuery.refetch()}
            disabled={listingsQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", listingsQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {dict.common.refresh}
          </Button>
          <Button asChild>
            <Link href="/dashboard/listings/new">
              <PlusCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {dict.donor.newSurplus}
            </Link>
          </Button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={dict.donor.tabsAria}>
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={cn(
              "min-h-[40px] rounded-md border px-3 text-xs font-semibold transition-colors",
              activeTab === tab.id
                ? "border-brand bg-brand text-white"
                : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {actionError ? (
        <OperationalErrorState
          title={dict.donor.actionBlockedTitle}
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      ) : null}

      {listingsQuery.isLoading ? (
        <RescueFeedSkeleton rows={4} />
      ) : listingsQuery.isError ? (
        <OperationalErrorState
          message={
            listingsQuery.error instanceof Error
              ? listingsQuery.error.message
              : dict.donor.loadErrorFallback
          }
          onRetry={() => void listingsQuery.refetch()}
        />
      ) : filteredListings.length === 0 ? (
        <ActionableEmptyState
          title={dict.donor.emptyTitle}
          description={dict.donor.emptyDesc}
          actionLabel={dict.donor.emptyAction}
          actionHref="/dashboard/listings/new"
        />
      ) : (
        <>
          {/* Desktop Operational Table */}
          <Card className="hidden overflow-hidden lg:block">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-subtle text-xs font-semibold uppercase tracking-wide text-ink-secondary">
                  <tr>
                    <th className="px-4 py-3">{dict.donor.colListing}</th>
                    <th className="px-4 py-3">{dict.donor.colQuantity}</th>
                    <th className="px-4 py-3">{dict.donor.colSafetyWindow}</th>
                    <th className="px-4 py-3">{dict.donor.colStatus}</th>
                    <th className="px-4 py-3 text-right">{dict.donor.colActions}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredListings.map((item) => {
                    const hasClaimQr =
                      item.active_claim !== null &&
                      (item.active_claim.status === "claimed" ||
                        item.active_claim.status === "en_route");
                    const canCancel =
                      item.effective_status === "available" || item.effective_status === "urgent";
                    const categoryLabel =
                      dict.common.foodCategories[item.food_category as FoodCategory] ??
                      item.food_category;

                    return (
                      <tr key={item.id} className="hover:bg-subtle/40">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink-primary">{item.title}</p>
                          <p className="mt-0.5 text-xs text-ink-secondary">
                            {categoryLabel} • {dict.common.storageShort[item.storage_type]} •{" "}
                            {item.pickup_address}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-ink-primary">
                          <div>
                            {item.quantity_portions} {dict.common.portionsUnit}
                          </div>
                          <div className="text-ink-secondary">{item.weight_kg.toFixed(1)} kg</div>
                        </td>
                        <td className="px-4 py-3.5">
                          <LiveCountdownBadge safeUntil={item.safe_until} />
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={getStatusBadgeVariant(item.effective_status)}
                            className="font-mono uppercase"
                          >
                            {dict.common.listingStatuses[item.effective_status]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            {hasClaimQr ? (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => setSelectedQrListing(item)}
                              >
                                <QrCode className="h-3.5 w-3.5" strokeWidth={1.75} />
                                {dict.donor.showQr}
                              </Button>
                            ) : null}
                            {canCancel ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={cancelListingMutation.isPending}
                                onClick={() => cancelListingMutation.mutate(item.id)}
                              >
                                <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
                                {dict.donor.cancelListing}
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Mobile / Tablet Card Layout */}
          <div className="space-y-3 lg:hidden">
            {filteredListings.map((item) => {
              const hasClaimQr =
                item.active_claim !== null &&
                (item.active_claim.status === "claimed" || item.active_claim.status === "en_route");
              const canCancel =
                item.effective_status === "available" || item.effective_status === "urgent";

              return (
                <Card key={item.id} className="min-w-0">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="break-words text-sm font-semibold text-ink-primary">
                          {item.title}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-ink-secondary">
                          <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">{item.pickup_address}</span>
                        </p>
                      </div>
                      <Badge
                        variant={getStatusBadgeVariant(item.effective_status)}
                        className="shrink-0 font-mono uppercase"
                      >
                        {dict.common.listingStatuses[item.effective_status]}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {item.quantity_portions} {dict.common.portionsUnit} (
                        {item.weight_kg.toFixed(1)} kg)
                      </span>
                      <LiveCountdownBadge safeUntil={item.safe_until} />
                    </div>

                    {hasClaimQr || canCancel ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {hasClaimQr ? (
                          <Button
                            type="button"
                            size="sm"
                            className="flex-1"
                            onClick={() => setSelectedQrListing(item)}
                          >
                            <QrCode className="h-4 w-4" strokeWidth={1.75} />
                            {dict.donor.showQr}
                          </Button>
                        ) : null}
                        {canCancel ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            disabled={cancelListingMutation.isPending}
                            onClick={() => cancelListingMutation.mutate(item.id)}
                          >
                            <Ban className="h-4 w-4" strokeWidth={1.75} />
                            {dict.donor.cancelListing}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </>
      )}

      {/* Donor Handover QR Modal */}
      <Dialog
        open={selectedQrListing !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedQrListing(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{dict.donor.qrModalTitle}</DialogTitle>
            <DialogDescription>{dict.donor.qrModalDesc}</DialogDescription>
          </DialogHeader>
          {selectedQrListing?.active_claim ? (
            <div className="mt-4">
              <HandoverQrCard
                handoverCode={selectedQrListing.active_claim.handover_code}
                listingTitle={selectedQrListing.title}
                portions={selectedQrListing.active_claim.claimed_portions}
              />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
