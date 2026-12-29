"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  Copy,
  Eye,
  FileDown,
  Loader2,
  MapPin,
  Package,
  PlusCircle,
  QrCode,
  RefreshCw,
  Thermometer,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MealPhoto } from "@/components/features/brand/meal-photo";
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
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { buildSingleListingEsgData } from "@/lib/domain/esg-certificate";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Locale } from "@/lib/i18n/types";
import { downloadEsgCertificatePdf } from "@/lib/pdf/esg-pdf-generator";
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

function formatTimestamp(iso: string, locale: Locale): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return iso;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Jakarta",
  }).format(new Date(ms));
}

export interface DonorListingsViewProps {
  admin?: boolean;
  initialDemoListings?: EnrichedSurplusListing[];
  demoMode?: boolean;
}

export function DonorListingsView({
  admin = false,
  initialDemoListings,
  demoMode = false,
}: DonorListingsViewProps = {}) {
  const { locale, dict } = useI18n();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<DonorFilterTab>("all");
  const [selectedQrListing, setSelectedQrListing] = useState<EnrichedSurplusListing | null>(null);
  const [selectedDetailListing, setSelectedDetailListing] = useState<EnrichedSurplusListing | null>(
    null,
  );
  const [actionError, setActionError] = useState<string | null>(null);
  const [downloadingEsgId, setDownloadingEsgId] = useState<string | null>(null);

  const filterTabs: readonly { id: DonorFilterTab; label: string }[] = [
    { id: "all", label: dict.donor.tabs.all },
    { id: "active", label: dict.donor.tabs.active },
    { id: "claimed", label: dict.donor.tabs.claimed },
    { id: "delivered", label: dict.donor.tabs.delivered },
    { id: "closed", label: dict.donor.tabs.closed },
  ];

  const listingsQuery = useQuery({
    queryKey: ["listings", admin ? "all" : "mine", demoMode ? "demo" : "live"],
    enabled: !demoMode,
    queryFn: async () => {
      const response = await fetch(
        "/api/listings?mine=true&include_expired=true&limit=100" + (admin ? "&scope=all" : ""),
      );
      const json = (await response.json()) as {
        listings?: EnrichedSurplusListing[];
        error?: { message?: string };
      };
      if (!response.ok || !json.listings) {
        throw new Error(json.error?.message ?? dict.donor.loadErrorFallback);
      }
      return json.listings;
    },
    ...(initialDemoListings ? { initialData: initialDemoListings } : {}),
  });

  async function handleDownloadEsg(listing: EnrichedSurplusListing) {
    setActionError(null);
    setDownloadingEsgId(listing.id);
    try {
      const payload = buildSingleListingEsgData({
        listing,
        donorOrganization: listing.donor?.organization_name ?? listing.donor?.full_name ?? null,
        donorCoordinator: listing.donor?.full_name ?? null,
        locale,
      });
      await downloadEsgCertificatePdf(payload);
    } catch {
      setActionError(dict.donor.loadErrorFallback);
    } finally {
      setDownloadingEsgId(null);
    }
  }

  const [cancelTarget, setCancelTarget] = useState<EnrichedSurplusListing | null>(null);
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
    const items = demoMode ? (initialDemoListings ?? []) : (listingsQuery.data ?? []);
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
  }, [activeTab, demoMode, initialDemoListings, listingsQuery.data]);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {admin ? dict.common.roles.admin : dict.donor.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {admin ? dict.nav.listingsAdmin : dict.donor.title}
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

      {!demoMode && listingsQuery.isLoading ? (
        <RescueFeedSkeleton rows={4} />
      ) : !demoMode && listingsQuery.isError ? (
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
                    const isDelivered = item.effective_status === "delivered";
                    const isClosedOrDelivered =
                      isDelivered ||
                      item.effective_status === "expired" ||
                      item.effective_status === "cancelled";
                    const categoryLabel =
                      dict.common.foodCategories[item.food_category as FoodCategory] ??
                      item.food_category;

                    return (
                      <tr key={item.id} className="hover:bg-subtle/40">
                        <td className="px-4 py-3.5">
                          <div className="pr-thumb">
                            <MealPhoto meal={item} sizes="54px" illustration="" />
                          </div>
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
                          {isClosedOrDelivered ? (
                            <span className="text-xs text-ink-secondary">
                              {formatTimestamp(item.safe_until, locale)}
                            </span>
                          ) : (
                            <LiveCountdownBadge safeUntil={item.safe_until} />
                          )}
                        </td>
                        <td className="px-4 py-3.5">
                          <Badge
                            variant={getStatusBadgeVariant(item.effective_status)}
                            className="font-mono uppercase tracking-wider"
                          >
                            {dict.common.listingStatuses[item.effective_status]}
                          </Badge>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {hasClaimQr ? (
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => setSelectedQrListing(item)}
                              >
                                <QrCode
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                {dict.donor.showQr}
                              </Button>
                            ) : null}
                            {canCancel && !demoMode ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={cancelListingMutation.isPending}
                                onClick={() => setCancelTarget(item)}
                              >
                                <Ban
                                  className="h-3.5 w-3.5"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                {dict.donor.cancelListing}
                              </Button>
                            ) : null}
                            {isDelivered ? (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                data-testid={`download-esg-cert-${item.id}`}
                                className="border border-brand/30 bg-brand-mint text-brand hover:bg-brand-mint/80"
                                disabled={downloadingEsgId === item.id}
                                onClick={() => void handleDownloadEsg(item)}
                              >
                                {downloadingEsgId === item.id ? (
                                  <Loader2
                                    className="h-3.5 w-3.5 animate-spin"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <FileDown
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                )}
                                {downloadingEsgId === item.id
                                  ? dict.donor.downloadingEsg
                                  : dict.donor.downloadEsgCertificate}
                              </Button>
                            ) : null}
                            {isClosedOrDelivered ? (
                              <>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setSelectedDetailListing(item)}
                                >
                                  <Eye
                                    className="h-3.5 w-3.5"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  {dict.donor.viewDetail}
                                </Button>
                                <Button asChild size="sm">
                                  <Link href={`/dashboard/listings/new?duplicateFrom=${item.id}`}>
                                    <Copy
                                      className="h-3.5 w-3.5"
                                      strokeWidth={1.75}
                                      aria-hidden="true"
                                    />
                                    {dict.donor.duplicateRepost}
                                  </Link>
                                </Button>
                              </>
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
              const isDelivered = item.effective_status === "delivered";
              const isClosedOrDelivered =
                isDelivered ||
                item.effective_status === "expired" ||
                item.effective_status === "cancelled";

              return (
                <Card key={item.id} className="min-w-0">
                  <CardContent className="space-y-3 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="pr-thumb">
                        <MealPhoto meal={item} sizes="54px" illustration="" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="break-words text-sm font-semibold text-ink-primary">
                          {item.title}
                        </p>
                        <p className="flex items-center gap-1 text-xs text-ink-secondary">
                          <MapPin
                            className="h-3.5 w-3.5 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.pickup_address}</span>
                        </p>
                      </div>
                      <Badge
                        variant={getStatusBadgeVariant(item.effective_status)}
                        className="shrink-0 font-mono uppercase tracking-wider"
                      >
                        {dict.common.listingStatuses[item.effective_status]}
                      </Badge>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-ink-primary">
                        <Package
                          className="h-3.5 w-3.5 text-ink-secondary"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        {item.quantity_portions} {dict.common.portionsUnit} (
                        {item.weight_kg.toFixed(1)} kg)
                      </span>
                      {isClosedOrDelivered ? (
                        <span className="text-xs text-ink-secondary">
                          {formatTimestamp(item.safe_until, locale)}
                        </span>
                      ) : (
                        <LiveCountdownBadge safeUntil={item.safe_until} />
                      )}
                    </div>

                    {hasClaimQr || canCancel || isClosedOrDelivered ? (
                      <div className="flex flex-wrap gap-2 pt-1">
                        {hasClaimQr ? (
                          <Button
                            type="button"
                            size="sm"
                            className="flex-1"
                            onClick={() => setSelectedQrListing(item)}
                          >
                            <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            {dict.donor.showQr}
                          </Button>
                        ) : null}
                        {canCancel && !demoMode ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="flex-1"
                            disabled={cancelListingMutation.isPending}
                            onClick={() => setCancelTarget(item)}
                          >
                            <Ban className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            {dict.donor.cancelListing}
                          </Button>
                        ) : null}
                        {isDelivered ? (
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            className="w-full border border-brand/30 bg-brand-mint text-brand hover:bg-brand-mint/80"
                            disabled={downloadingEsgId === item.id}
                            onClick={() => void handleDownloadEsg(item)}
                          >
                            {downloadingEsgId === item.id ? (
                              <Loader2
                                className="h-4 w-4 animate-spin"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            ) : (
                              <FileDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                            )}
                            {downloadingEsgId === item.id
                              ? dict.donor.downloadingEsg
                              : dict.donor.downloadEsgCertificate}
                          </Button>
                        ) : null}
                        {isClosedOrDelivered ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="flex-1"
                              onClick={() => setSelectedDetailListing(item)}
                            >
                              <Eye className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              {dict.donor.viewDetail}
                            </Button>
                            <Button asChild size="sm" className="flex-1">
                              <Link href={`/dashboard/listings/new?duplicateFrom=${item.id}`}>
                                <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                                {dict.donor.duplicateRepost}
                              </Link>
                            </Button>
                          </>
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
        open={!!cancelTarget}
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {locale === "id" ? "Batalkan donasi ini?" : "Cancel this donation?"}
            </DialogTitle>
            <DialogDescription>
              {cancelTarget?.title} · {cancelTarget?.quantity_portions} {dict.common.portionsUnit}.{" "}
              {locale === "id"
                ? "Makanan ini tidak akan terlihat lagi oleh penerima."
                : "Recipients will no longer see this offer."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelTarget(null)}>
              {locale === "id" ? "Kembali" : "Go back"}
            </Button>
            <Button
              onClick={() => {
                if (cancelTarget) cancelListingMutation.mutate(cancelTarget.id);
                setCancelTarget(null);
              }}
            >
              {dict.donor.cancelListing}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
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

      {/* Historical / Closed Listing Detail Modal */}
      <Dialog
        open={selectedDetailListing !== null}
        onOpenChange={(open) => {
          if (!open) setSelectedDetailListing(null);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{dict.donor.detailModalTitle}</DialogTitle>
            <DialogDescription>{dict.donor.detailModalDesc}</DialogDescription>
          </DialogHeader>
          {selectedDetailListing ? (
            <div className="mt-2 space-y-4">
              {selectedDetailListing.image_url ? (
                <div className="relative aspect-[16/9] w-full overflow-hidden rounded-lg border border-border bg-subtle">
                  <Image
                    src={selectedDetailListing.image_url}
                    alt={selectedDetailListing.title}
                    fill
                    unoptimized
                    className="object-cover"
                  />
                </div>
              ) : null}

              <div className="flex flex-wrap items-start justify-between gap-2">
                <h3 className="text-base font-semibold text-ink-primary">
                  {selectedDetailListing.title}
                </h3>
                <Badge
                  variant={getStatusBadgeVariant(selectedDetailListing.effective_status)}
                  className="font-mono uppercase tracking-wider"
                >
                  {dict.common.listingStatuses[selectedDetailListing.effective_status]}
                </Badge>
              </div>

              <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-subtle/50 p-3.5 text-xs">
                <div>
                  <dt className="text-ink-secondary">{dict.donor.detailCategory}</dt>
                  <dd className="mt-0.5 font-medium text-ink-primary">
                    {dict.common.foodCategories[
                      selectedDetailListing.food_category as FoodCategory
                    ] ?? selectedDetailListing.food_category}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{dict.donor.detailStorage}</dt>
                  <dd className="mt-0.5 inline-flex items-center gap-1 font-medium text-ink-primary">
                    <Thermometer className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                    {dict.common.storageTypes[selectedDetailListing.storage_type]}
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{dict.donor.detailQuantity}</dt>
                  <dd className="mt-0.5 font-mono font-semibold text-ink-primary tabular-nums">
                    {selectedDetailListing.quantity_portions} {dict.common.portionsUnit} ·{" "}
                    {selectedDetailListing.weight_kg.toFixed(1)} kg
                  </dd>
                </div>
                <div>
                  <dt className="text-ink-secondary">{dict.donor.detailSafeUntil}</dt>
                  <dd className="mt-0.5 font-mono text-ink-primary tabular-nums">
                    {formatTimestamp(selectedDetailListing.safe_until, locale)}
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-ink-secondary">{dict.donor.detailAddress}</dt>
                  <dd className="mt-0.5 text-ink-primary">
                    {selectedDetailListing.pickup_address}
                  </dd>
                </div>
                {selectedDetailListing.latitude !== null &&
                selectedDetailListing.longitude !== null ? (
                  <div>
                    <dt className="text-ink-secondary">{dict.donor.detailCoords}</dt>
                    <dd className="mt-0.5 font-mono text-ink-primary tabular-nums">
                      {selectedDetailListing.latitude.toFixed(5)},{" "}
                      {selectedDetailListing.longitude.toFixed(5)}
                    </dd>
                  </div>
                ) : null}
                <div>
                  <dt className="text-ink-secondary">{dict.donor.detailCreatedAt}</dt>
                  <dd className="mt-0.5 font-mono text-ink-primary tabular-nums">
                    {formatTimestamp(selectedDetailListing.created_at, locale)}
                  </dd>
                </div>
              </dl>

              {selectedDetailListing.safety_notes ? (
                <div className="rounded-md border border-border bg-surface p-3 text-xs">
                  <p className="font-semibold text-ink-primary">{dict.donor.detailNotes}</p>
                  <p className="mt-1 leading-relaxed text-ink-secondary">
                    {selectedDetailListing.safety_notes}
                  </p>
                </div>
              ) : null}

              {selectedDetailListing.active_claim ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-brand/25 bg-brand-mint px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-semibold text-brand">{dict.donor.detailClaimSummary}</p>
                    <p className="text-ink-secondary">
                      {selectedDetailListing.active_claim.claimed_portions}{" "}
                      {dict.common.portionsUnit} ·{" "}
                      {dict.common.claimStatuses[selectedDetailListing.active_claim.status]}
                    </p>
                  </div>
                  <div className="text-right font-mono">
                    <p className="text-xs uppercase tracking-wider text-ink-secondary">
                      {dict.donor.detailHandoverCode}
                    </p>
                    <p className="font-bold text-brand">
                      {selectedDetailListing.active_claim.handover_code}
                    </p>
                  </div>
                </div>
              ) : null}

              <DialogFooter className="gap-2 sm:gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedDetailListing(null)}
                >
                  {dict.common.cancel}
                </Button>
                {selectedDetailListing.effective_status === "delivered" ? (
                  <Button
                    type="button"
                    variant="secondary"
                    className="border border-brand/30 bg-brand-mint text-brand hover:bg-brand-mint/80"
                    disabled={downloadingEsgId === selectedDetailListing.id}
                    onClick={() => void handleDownloadEsg(selectedDetailListing)}
                  >
                    <FileDown className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {dict.donor.downloadEsgCertificate}
                  </Button>
                ) : null}
                <Button asChild>
                  <Link href={`/dashboard/listings/new?duplicateFrom=${selectedDetailListing.id}`}>
                    <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    {dict.donor.duplicateRepost}
                  </Link>
                </Button>
              </DialogFooter>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
