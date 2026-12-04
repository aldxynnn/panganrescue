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
import { FOOD_CATEGORY_LABELS, type FoodCategory } from "@/lib/validators/listing";
import { cn } from "@/lib/utils";
import type { EnrichedSurplusListing } from "@/services/listings";

type DonorFilterTab = "all" | "active" | "claimed" | "delivered" | "closed";

const FILTER_TABS: readonly { id: DonorFilterTab; label: string }[] = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "claimed", label: "Claimed / Handover" },
  { id: "delivered", label: "Delivered" },
  { id: "closed", label: "Expired / Cancelled" },
];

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
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DonorFilterTab>("all");
  const [selectedQrListing, setSelectedQrListing] = useState<EnrichedSurplusListing | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const listingsQuery = useQuery({
    queryKey: ["listings", "mine"],
    queryFn: async () => {
      const response = await fetch("/api/listings?mine=true&include_expired=true&limit=100");
      const json = (await response.json()) as {
        listings?: EnrichedSurplusListing[];
        error?: { message?: string };
      };
      if (!response.ok || !json.listings) {
        throw new Error(json.error?.message ?? "Unable to load your surplus listings.");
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
        throw new Error(json.error?.message ?? "Unable to cancel listing.");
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
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            Donor Operations
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            My Surplus Listings
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Track posted surplus, monitor expiry windows, and display handover QR codes to couriers.
          </p>
        </div>
        <div className="flex items-center gap-2">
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
            Refresh
          </Button>
          <Button asChild>
            <Link href="/dashboard/listings/new">
              <PlusCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              New Surplus
            </Link>
          </Button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter donor listings">
        {FILTER_TABS.map((tab) => (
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
          title="Listing action blocked"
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
              : "Failed to load listings."
          }
          onRetry={() => void listingsQuery.refetch()}
        />
      ) : filteredListings.length === 0 ? (
        <ActionableEmptyState
          title="No listings in this view"
          description="Post surplus meals, bakery items, or fresh produce so local outreach teams and couriers can rescue them before expiry."
          actionLabel="Post Surplus Listing"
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
                    <th className="px-4 py-3">Listing</th>
                    <th className="px-4 py-3">Quantity</th>
                    <th className="px-4 py-3">Safety Window</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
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
                      FOOD_CATEGORY_LABELS[item.food_category as FoodCategory] ??
                      item.food_category;

                    return (
                      <tr key={item.id} className="hover:bg-subtle/40">
                        <td className="px-4 py-3.5">
                          <p className="font-semibold text-ink-primary">{item.title}</p>
                          <p className="mt-0.5 text-xs text-ink-secondary">
                            {categoryLabel} • {item.storage_type} • {item.pickup_address}
                          </p>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-xs text-ink-primary">
                          <div>{item.quantity_portions} portions</div>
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
                            {item.effective_status}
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
                                Show Handover QR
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
                                Cancel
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
                <Card key={item.id}>
                  <CardContent className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-ink-primary">{item.title}</p>
                        <p className="flex items-center gap-1 text-xs text-ink-secondary">
                          <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="truncate">{item.pickup_address}</span>
                        </p>
                      </div>
                      <Badge
                        variant={getStatusBadgeVariant(item.effective_status)}
                        className="shrink-0 font-mono uppercase"
                      >
                        {item.effective_status}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {item.quantity_portions} portions ({item.weight_kg.toFixed(1)} kg)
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
                            Show Handover QR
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
                            Cancel Listing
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
            <DialogTitle>Pickup Handover Verification</DialogTitle>
            <DialogDescription>
              Ask the assigned courier to scan this QR code or enter the code after completing the
              food safety checklist.
            </DialogDescription>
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
