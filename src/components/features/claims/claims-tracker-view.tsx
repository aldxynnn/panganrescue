"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  Route,
  ShieldCheck,
  Truck,
} from "lucide-react";
import dynamic from "next/dynamic";
import { useState } from "react";
import { UrgentSurplusAlertControl } from "@/components/features/alerts/urgent-surplus-alert-control";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { DEFAULT_SEARCH_COORDINATES, type GeoCoordinate } from "@/lib/domain/matching";
import { formatPodDistance } from "@/lib/domain/pod-geofence";
import { buildWhatsAppCoordinationUrl } from "@/lib/domain/whatsapp";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { ClaimTransitionInput } from "@/lib/validators/claim";
import type { EnrichedClaim } from "@/services/claims";
import type { ClaimStatus } from "@/types/database";

const CourierRoutePanel = dynamic(
  () =>
    import("@/components/features/map/courier-route-panel").then((mod) => mod.CourierRoutePanel),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[220px] w-full rounded-lg" />,
  },
);

const PROGRESS_STATUSES = ["claimed", "en_route", "picked_up", "delivered"] as const;

function getStepIndex(status: ClaimStatus): number {
  if (status === "cancelled") return -1;
  return PROGRESS_STATUSES.indexOf(status);
}

function getClaimBadgeVariant(status: ClaimStatus) {
  switch (status) {
    case "delivered":
      return "ok" as const;
    case "picked_up":
    case "en_route":
      return "brand" as const;
    case "claimed":
      return "urgent" as const;
    case "cancelled":
    default:
      return "expired" as const;
  }
}

function resolveClaimRouteEndpoints(claim: EnrichedClaim): {
  origin: GeoCoordinate;
  destination: GeoCoordinate;
} | null {
  if (!claim.listing || claim.listing.latitude === null || claim.listing.longitude === null) {
    return null;
  }

  const origin: GeoCoordinate = {
    latitude: claim.listing.latitude,
    longitude: claim.listing.longitude,
  };

  if (
    typeof claim.recipient?.latitude === "number" &&
    typeof claim.recipient?.longitude === "number"
  ) {
    return {
      origin,
      destination: {
        latitude: claim.recipient.latitude,
        longitude: claim.recipient.longitude,
      },
    };
  }

  return {
    origin,
    destination: {
      latitude: DEFAULT_SEARCH_COORDINATES.latitude,
      longitude: DEFAULT_SEARCH_COORDINATES.longitude,
    },
  };
}

export interface ClaimsTrackerViewProps {
  initialDemoClaims?: EnrichedClaim[];
  demoMode?: boolean;
}

export function ClaimsTrackerView({
  initialDemoClaims,
  demoMode = false,
}: ClaimsTrackerViewProps = {}) {
  const { locale, dict } = useI18n();
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);
  const [expandedRoutes, setExpandedRoutes] = useState<Record<string, boolean>>({});

  const claimsQuery = useQuery({
    queryKey: ["claims", "mine", demoMode ? "demo" : "live"],
    enabled: !demoMode,
    queryFn: async () => {
      const response = await fetch("/api/claims?scope=mine");
      const json = (await response.json()) as {
        claims?: EnrichedClaim[];
        error?: { message?: string };
      };
      if (!response.ok || !json.claims) {
        throw new Error(json.error?.message ?? dict.claims.loadErrorFallback);
      }
      return json.claims;
    },
    ...(initialDemoClaims ? { initialData: initialDemoClaims } : {}),
    refetchInterval: demoMode ? false : 20_000,
  });

  const transitionMutation = useMutation({
    mutationFn: async ({
      claimId,
      payload,
    }: {
      claimId: string;
      payload: ClaimTransitionInput;
    }) => {
      const response = await fetch(`/api/claims/${claimId}/transition`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as { error?: { message?: string } };
      if (!response.ok) {
        throw new Error(json.error?.message ?? dict.claims.updateErrorFallback);
      }
      return json;
    },
    onSuccess: async () => {
      setActionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["claims"] }),
        queryClient.invalidateQueries({ queryKey: ["listings"] }),
      ]);
    },
    onError: (err: Error) => {
      setActionError(err.message);
    },
  });

  const claims = demoMode ? (initialDemoClaims ?? []) : (claimsQuery.data ?? []);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.claims.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.claims.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.claims.subtitle}</p>
        </div>
        {!demoMode ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void claimsQuery.refetch()}
            disabled={claimsQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", claimsQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {dict.common.refresh}
          </Button>
        ) : null}
      </div>

      {/* Realtime Urgent Surplus Opt-In Alert Toggle */}
      <UrgentSurplusAlertControl compact rescueHref="/dashboard/rescue" />

      {actionError ? (
        <OperationalErrorState
          title={dict.claims.updateErrorTitle}
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      ) : null}

      {!demoMode && claimsQuery.isLoading ? (
        <RescueFeedSkeleton rows={3} />
      ) : !demoMode && claimsQuery.isError ? (
        <OperationalErrorState
          message={
            claimsQuery.error instanceof Error
              ? claimsQuery.error.message
              : dict.claims.loadErrorFallback
          }
          onRetry={() => void claimsQuery.refetch()}
        />
      ) : claims.length === 0 ? (
        <ActionableEmptyState
          title={dict.claims.emptyTitle}
          description={dict.claims.emptyDesc}
          actionLabel={dict.claims.emptyAction}
          actionHref="/dashboard/rescue"
        />
      ) : (
        <div className="space-y-4">
          {claims.map((claim) => {
            const activeStepIndex = getStepIndex(claim.status);
            const isActiveClaim =
              claim.status === "claimed" ||
              claim.status === "en_route" ||
              claim.status === "picked_up";
            const canConfirmDelivery = claim.status === "picked_up";
            const canCancel = claim.status === "claimed" || claim.status === "en_route";

            const contactPhone = claim.courier?.phone ?? claim.donor?.phone ?? null;
            const contactName =
              claim.courier?.full_name ??
              claim.donor?.organization_name ??
              claim.donor?.full_name ??
              null;

            const whatsappUrl =
              isActiveClaim && claim.listing
                ? buildWhatsAppCoordinationUrl({
                    phone: contactPhone,
                    allowPhoneFallback: true,
                    handoverCode: claim.handover_code,
                    foodTitle: claim.listing.title,
                    pickupAddress: claim.listing.pickup_address,
                    safeUntil: claim.listing.safe_until,
                    latitude: claim.listing.latitude,
                    longitude: claim.listing.longitude,
                    portions: claim.claimed_portions,
                    counterpartyName: contactName,
                    locale,
                  })
                : null;

            const routeEndpoints = isActiveClaim ? resolveClaimRouteEndpoints(claim) : null;
            const isRouteOpen =
              expandedRoutes[claim.id] ??
              (claim.status === "en_route" || claim.status === "picked_up");
            const hasPodDistance =
              typeof claim.pod_distance_m === "number" && Number.isFinite(claim.pod_distance_m);

            return (
              <Card key={claim.id} className="pr-claim min-w-0">
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="break-words text-base font-semibold tracking-tight text-ink-primary">
                          {claim.listing?.title ?? dict.claims.fallbackTitle}
                        </h2>
                        <Badge
                          variant={getClaimBadgeVariant(claim.status)}
                          className="font-mono uppercase tracking-wider"
                        >
                          {dict.common.claimStatuses[claim.status]}
                        </Badge>
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span className="break-words">
                          {claim.listing?.pickup_address ?? dict.claims.addressPending}
                        </span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {claim.listing &&
                      (claim.status === "claimed" || claim.status === "en_route") ? (
                        <LiveCountdownBadge safeUntil={claim.listing.safe_until} />
                      ) : null}
                      {claim.handover_code ? (
                        <span className="rounded-md border border-border bg-subtle px-2.5 py-1 font-mono text-xs font-bold text-ink-primary tabular-nums">
                          {claim.handover_code}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* 4-Step Progress Tracker */}
                  {claim.status !== "cancelled" ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PROGRESS_STATUSES.map((stepStatus, index) => {
                        const completed = index <= activeStepIndex;
                        return (
                          <div
                            key={stepStatus}
                            className={cn(
                              "flex min-w-0 items-center gap-2 rounded-md border px-2.5 py-2 text-xs font-medium",
                              completed
                                ? "border-brand/30 bg-brand-mint text-brand"
                                : "border-border bg-subtle text-ink-secondary",
                            )}
                          >
                            <CheckCircle2
                              className={cn(
                                "h-3.5 w-3.5 shrink-0",
                                completed ? "text-brand" : "text-ink-secondary/50",
                              )}
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="truncate">{dict.claims.steps[stepStatus]}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Route Polyline & ETA Panel for Active Claims */}
                  {routeEndpoints && isRouteOpen ? (
                    <CourierRoutePanel
                      origin={routeEndpoints.origin}
                      destination={routeEndpoints.destination}
                      originLabel={claim.donor?.organization_name ?? dict.routing.originPinLabel}
                      destinationLabel={
                        claim.recipient?.organization_name ?? dict.routing.destPinLabel
                      }
                    />
                  ) : null}

                  {/* Delivered POD Geofence Verification Badge */}
                  {claim.status === "delivered" && (
                    <details className="pr-receipt">
                      <summary>
                        {locale === "id" ? "Jejak porsi" : "Portion trail"} ·{" "}
                        {claim.claimed_portions} {dict.common.portionsUnit}
                      </summary>
                      <div className="pr-proof">
                        <span>
                          {claim.claimed_portions} <em>{dict.common.portionsUnit}</em>
                        </span>
                        <b>
                          <CheckCircle2 size={18} />
                          {locale === "id" ? "Diterima" : "Received"}
                        </b>
                      </div>
                      <dl>
                        <div>
                          <dt>{locale === "id" ? "Dapur" : "Kitchen"}</dt>
                          <dd>{claim.donor?.organization_name ?? claim.donor?.full_name ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>{locale === "id" ? "Makanan" : "Food"}</dt>
                          <dd>{claim.listing?.title ?? "–"}</dd>
                        </div>
                        <div>
                          <dt>{locale === "id" ? "Diklaim" : "Claimed"}</dt>
                          <dd>
                            {new Date(claim.claimed_at).toLocaleString(
                              locale === "id" ? "id-ID" : "en-GB",
                            )}
                          </dd>
                        </div>
                        <div>
                          <dt>{locale === "id" ? "Diterima" : "Received"}</dt>
                          <dd>
                            {claim.delivered_at
                              ? new Date(claim.delivered_at).toLocaleString(
                                  locale === "id" ? "id-ID" : "en-GB",
                                )
                              : "–"}
                          </dd>
                        </div>
                        <div>
                          <dt>{locale === "id" ? "Penerima" : "Recipient"}</dt>
                          <dd>
                            {claim.recipient?.organization_name ??
                              claim.recipient?.full_name ??
                              "–"}
                          </dd>
                        </div>
                      </dl>
                    </details>
                  )}
                  {claim.status === "delivered" && hasPodDistance ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        variant={claim.pod_geofence_verified ? "ok" : "urgent"}
                        className="font-mono text-xs"
                      >
                        {claim.pod_geofence_verified ? (
                          <ShieldCheck
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        ) : (
                          <AlertTriangle
                            className="h-3.5 w-3.5"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                        )}
                        {claim.pod_geofence_verified
                          ? dict.pod.badgeVerified
                          : dict.pod.badgeOutsideRadius}{" "}
                        ({formatPodDistance(claim.pod_distance_m)})
                      </Badge>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-ink-secondary">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1 font-mono text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {claim.claimed_portions} {dict.common.portionsUnit}
                      </span>
                      {claim.courier ? (
                        <span className="inline-flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                          {dict.claims.courierPrefix} {claim.courier.full_name}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <ClipboardCheck
                            className="h-3.5 w-3.5 text-ink-secondary"
                            strokeWidth={1.75}
                          />
                          {dict.claims.awaitingCourier}
                        </span>
                      )}
                      {claim.safety_checklist.packaging_intact &&
                      claim.safety_checklist.no_spoilage_odor &&
                      claim.safety_checklist.temperature_verified ? (
                        <span className="inline-flex items-center gap-1 text-status-ok">
                          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {dict.claims.safetyPassed}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {routeEndpoints ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setExpandedRoutes((prev) => ({
                              ...prev,
                              [claim.id]: !isRouteOpen,
                            }))
                          }
                        >
                          <Route className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          {isRouteOpen ? dict.routing.hideRouteBtn : dict.routing.showRouteBtn}
                        </Button>
                      ) : null}

                      {whatsappUrl ? (
                        <Button asChild variant="outline" size="sm">
                          <a
                            href={whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            data-testid={`whatsapp-coordinate-claim-${claim.id}`}
                          >
                            <MessageCircle
                              className="h-3.5 w-3.5 text-brand"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            {dict.whatsapp.coordinateBtn}
                          </a>
                        </Button>
                      ) : null}

                      {canConfirmDelivery && !demoMode ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              claimId: claim.id,
                              payload: { action: "deliver" },
                            })
                          }
                        >
                          {transitionMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          )}
                          {dict.claims.confirmDeliveryBtn}
                        </Button>
                      ) : null}

                      {canCancel && !demoMode ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              claimId: claim.id,
                              payload: {
                                action: "cancel",
                                reason: dict.claims.cancelReason,
                              },
                            })
                          }
                        >
                          <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {dict.claims.cancelClaimBtn}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
