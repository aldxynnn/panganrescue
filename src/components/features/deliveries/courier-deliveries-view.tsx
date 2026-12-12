"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Camera,
  Check,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  Truck,
} from "lucide-react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import { UrgentSurplusAlertControl } from "@/components/features/alerts/urgent-surplus-alert-control";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { QrScannerInput } from "@/components/features/qr/qr-scanner-input";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { validateSafetyChecklistComplete } from "@/lib/domain/handover";
import { DEFAULT_SEARCH_COORDINATES, type GeoCoordinate } from "@/lib/domain/matching";
import { evaluatePodGeofence, formatPodDistance } from "@/lib/domain/pod-geofence";
import { validateImageUploadMeta } from "@/lib/domain/upload";
import { buildWhatsAppCoordinationUrl } from "@/lib/domain/whatsapp";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { ClaimTransitionInput } from "@/lib/validators/claim";
import type { EnrichedClaim } from "@/services/claims";
import type { ClaimStatus, SafetyChecklist } from "@/types/database";

const CourierRoutePanel = dynamic(
  () =>
    import("@/components/features/map/courier-route-panel").then((mod) => mod.CourierRoutePanel),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[220px] w-full rounded-lg" />,
  },
);

const COURIER_STAGES = ["claimed", "en_route", "picked_up", "delivered"] as const;

function getStageIndex(status: ClaimStatus): number {
  if (status === "cancelled") return -1;
  return COURIER_STAGES.indexOf(status);
}

interface PickupFormDraft {
  handoverCode: string;
  packaging_intact: boolean;
  no_spoilage_odor: boolean;
  temperature_verified: boolean;
  allergen_labeled: boolean;
  notes: string;
}

interface PodDraft {
  photoUrl: string;
  localPreviewUrl: string | null;
  uploadingPhoto: boolean;
  uploadError: string | null;
  podLat: number | null;
  podLng: number | null;
  capturingGps: boolean;
  gpsMessage: string | null;
  manualCoordsOpen: boolean;
  manualLatText: string;
  manualLngText: string;
}

const DEFAULT_PICKUP_DRAFT: PickupFormDraft = {
  handoverCode: "",
  packaging_intact: false,
  no_spoilage_odor: false,
  temperature_verified: false,
  allergen_labeled: true,
  notes: "",
};

const DEFAULT_POD_DRAFT: PodDraft = {
  photoUrl: "",
  localPreviewUrl: null,
  uploadingPhoto: false,
  uploadError: null,
  podLat: null,
  podLng: null,
  capturingGps: false,
  gpsMessage: null,
  manualCoordsOpen: false,
  manualLatText: "",
  manualLngText: "",
};

function resolveTargetCoordinates(claim: EnrichedClaim): GeoCoordinate | null {
  if (
    typeof claim.recipient?.latitude === "number" &&
    typeof claim.recipient?.longitude === "number"
  ) {
    return {
      latitude: claim.recipient.latitude,
      longitude: claim.recipient.longitude,
    };
  }
  if (claim.listing && claim.listing.latitude !== null && claim.listing.longitude !== null) {
    return {
      latitude: claim.listing.latitude,
      longitude: claim.listing.longitude,
    };
  }
  return null;
}

function resolveCourierRouteEndpoints(claim: EnrichedClaim): {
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

function SafetyToggleRow({
  id,
  checked,
  onToggle,
  title,
  description,
  disabled,
}: {
  id: string;
  checked: boolean;
  onToggle: () => void;
  title: string;
  description: string;
  disabled?: boolean;
}) {
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={onToggle}
      className={cn(
        "flex min-h-[52px] w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60",
        checked ? "border-brand bg-brand-mint" : "border-border bg-surface hover:bg-subtle",
      )}
    >
      <span
        className={cn(
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-sm border",
          checked ? "border-brand bg-brand text-white" : "border-border bg-surface",
        )}
      >
        {checked ? <Check className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" /> : null}
      </span>
      <span className="min-w-0 space-y-0.5">
        <span className="block text-sm font-semibold text-ink-primary">{title}</span>
        <span className="block text-xs leading-relaxed text-ink-secondary">{description}</span>
      </span>
    </button>
  );
}

export interface CourierDeliveriesViewProps {
  initialDemoMyDeliveries?: EnrichedClaim[];
  initialDemoAvailable?: EnrichedClaim[];
  demoMode?: boolean;
}

export function CourierDeliveriesView({
  initialDemoMyDeliveries,
  initialDemoAvailable,
  demoMode = false,
}: CourierDeliveriesViewProps = {}) {
  const { locale, dict } = useI18n();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, PickupFormDraft>>({});
  const [podDrafts, setPodDrafts] = useState<Record<string, PodDraft>>({});
  const [expiredClaimIds, setExpiredClaimIds] = useState<Record<string, true>>({});
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const podFileRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const availableQuery = useQuery({
    queryKey: ["claims", "available_pickups", demoMode ? "demo" : "live"],
    enabled: !demoMode,
    queryFn: async () => {
      const response = await fetch("/api/claims?scope=available_pickups");
      const json = (await response.json()) as {
        claims?: EnrichedClaim[];
        error?: { message?: string };
      };
      if (!response.ok || !json.claims) {
        throw new Error(json.error?.message ?? dict.deliveries.availableLoadError);
      }
      return json.claims;
    },
    ...(initialDemoAvailable ? { initialData: initialDemoAvailable } : {}),
    refetchInterval: demoMode ? false : 20_000,
  });

  const myDeliveriesQuery = useQuery({
    queryKey: ["claims", "mine", demoMode ? "demo" : "live"],
    enabled: !demoMode,
    queryFn: async () => {
      const response = await fetch("/api/claims?scope=mine");
      const json = (await response.json()) as {
        claims?: EnrichedClaim[];
        error?: { message?: string };
      };
      if (!response.ok || !json.claims) {
        throw new Error(json.error?.message ?? dict.deliveries.activeLoadError);
      }
      return json.claims;
    },
    ...(initialDemoMyDeliveries ? { initialData: initialDemoMyDeliveries } : {}),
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
        throw new Error(json.error?.message ?? dict.deliveries.transitionFailed);
      }
      return json;
    },
    onSuccess: async () => {
      setTransitionError(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["claims"] }),
        queryClient.invalidateQueries({ queryKey: ["listings"] }),
      ]);
    },
    onError: (err: Error) => {
      setTransitionError(err.message);
    },
  });

  const handleClaimExpire = useCallback((claimId: string) => {
    setExpiredClaimIds((prev) => {
      if (prev[claimId]) return prev;
      return { ...prev, [claimId]: true };
    });
  }, []);

  function getDraft(claimId: string): PickupFormDraft {
    return drafts[claimId] ?? DEFAULT_PICKUP_DRAFT;
  }

  function updateDraft(claimId: string, patch: Partial<PickupFormDraft>) {
    setDrafts((prev) => ({
      ...prev,
      [claimId]: {
        ...(prev[claimId] ?? DEFAULT_PICKUP_DRAFT),
        ...patch,
      },
    }));
  }

  function getPodDraft(claimId: string): PodDraft {
    return podDrafts[claimId] ?? DEFAULT_POD_DRAFT;
  }

  function updatePodDraft(claimId: string, patch: Partial<PodDraft>) {
    setPodDrafts((prev) => ({
      ...prev,
      [claimId]: {
        ...(prev[claimId] ?? DEFAULT_POD_DRAFT),
        ...patch,
      },
    }));
  }

  function capturePodGps(claimId: string) {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      updatePodDraft(claimId, {
        capturingGps: false,
        gpsMessage: dict.pod.gpsDeniedFallback,
        manualCoordsOpen: true,
      });
      return;
    }

    updatePodDraft(claimId, { capturingGps: true, gpsMessage: null });

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = Number(position.coords.latitude.toFixed(6));
        const lng = Number(position.coords.longitude.toFixed(6));
        updatePodDraft(claimId, {
          capturingGps: false,
          podLat: lat,
          podLng: lng,
          manualLatText: String(lat),
          manualLngText: String(lng),
          gpsMessage: null,
        });
      },
      () => {
        updatePodDraft(claimId, {
          capturingGps: false,
          gpsMessage: dict.pod.gpsDeniedFallback,
          manualCoordsOpen: true,
        });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30_000 },
    );
  }

  async function handlePodPhotoUpload(claimId: string, file: File) {
    const meta = validateImageUploadMeta({ mimeType: file.type, sizeBytes: file.size });
    if (!meta.ok) {
      updatePodDraft(claimId, { uploadError: meta.message });
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const currentPod = getPodDraft(claimId);
    if (currentPod.localPreviewUrl) {
      URL.revokeObjectURL(currentPod.localPreviewUrl);
    }

    updatePodDraft(claimId, {
      localPreviewUrl: previewUrl,
      uploadError: null,
      uploadingPhoto: !demoMode,
    });

    // Trigger GPS capture automatically alongside POD photo upload if not yet captured
    if (currentPod.podLat === null || currentPod.podLng === null) {
      capturePodGps(claimId);
    }

    if (demoMode) {
      return;
    }

    try {
      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch("/api/uploads/pod-photo", {
        method: "POST",
        body: formData,
      });

      const json = (await response.json()) as {
        image?: { url: string };
        error?: { message?: string };
      };

      if (!response.ok || !json.image?.url) {
        updatePodDraft(claimId, {
          uploadingPhoto: false,
          uploadError: json.error?.message ?? dict.pod.uploadFailed,
        });
        return;
      }

      updatePodDraft(claimId, {
        uploadingPhoto: false,
        photoUrl: json.image.url,
        uploadError: null,
      });
    } catch {
      updatePodDraft(claimId, {
        uploadingPhoto: false,
        uploadError: dict.pod.uploadFailed,
      });
    }
  }

  const myDeliveries = demoMode ? (initialDemoMyDeliveries ?? []) : (myDeliveriesQuery.data ?? []);
  const availablePickups = demoMode ? (initialDemoAvailable ?? []) : (availableQuery.data ?? []);

  const activeDeliveries = myDeliveries.filter(
    (claim) => claim.status === "en_route" || claim.status === "picked_up",
  );
  const completedDeliveries = myDeliveries.filter((claim) => claim.status === "delivered");

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.deliveries.eyebrow}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.deliveries.title}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{dict.deliveries.subtitle}</p>
        </div>
        {!demoMode ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void availableQuery.refetch();
              void myDeliveriesQuery.refetch();
            }}
            disabled={availableQuery.isFetching || myDeliveriesQuery.isFetching}
          >
            <RefreshCw
              className={cn(
                "h-3.5 w-3.5",
                (availableQuery.isFetching || myDeliveriesQuery.isFetching) && "animate-spin",
              )}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {dict.deliveries.refreshQueues}
          </Button>
        ) : null}
      </div>

      {/* Realtime Urgent Surplus Opt-In Alert Toggle */}
      <UrgentSurplusAlertControl rescueHref="/dashboard/rescue" />

      {transitionError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-status-critical/40 bg-status-criticalTint px-4 py-3 text-sm text-status-criticalInk"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>{transitionError}</span>
        </div>
      ) : null}

      {/* Section 1: Active Courier Assignments */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight text-ink-primary">
          {dict.deliveries.activeHeading} ({activeDeliveries.length})
        </h2>

        {!demoMode && myDeliveriesQuery.isLoading ? (
          <RescueFeedSkeleton rows={2} />
        ) : !demoMode && myDeliveriesQuery.isError ? (
          <OperationalErrorState
            message={
              myDeliveriesQuery.error instanceof Error
                ? myDeliveriesQuery.error.message
                : dict.deliveries.activeLoadError
            }
            onRetry={() => void myDeliveriesQuery.refetch()}
          />
        ) : activeDeliveries.length === 0 ? (
          <ActionableEmptyState
            title={dict.deliveries.activeEmptyTitle}
            description={dict.deliveries.activeEmptyDesc}
          />
        ) : (
          <div className="space-y-4">
            {activeDeliveries.map((claim) => {
              const draft = getDraft(claim.id);
              const podDraft = getPodDraft(claim.id);
              const stageIndex = getStageIndex(claim.status);
              const isExpiredNow =
                Boolean(expiredClaimIds[claim.id]) ||
                (claim.listing ? claim.listing.remaining_ms <= 0 : false);
              const checklistValidation = validateSafetyChecklistComplete({
                packaging_intact: draft.packaging_intact,
                no_spoilage_odor: draft.no_spoilage_odor,
                temperature_verified: draft.temperature_verified,
              });
              const storageType = claim.listing?.storage_type ?? "chilled";
              const canConfirmPickup =
                claim.status === "en_route" &&
                !isExpiredNow &&
                checklistValidation.valid &&
                draft.handoverCode.trim().length >= 6;

              const routeEndpoints = resolveCourierRouteEndpoints(claim);
              const targetCoords = resolveTargetCoordinates(claim);
              const podEval = evaluatePodGeofence({
                courierLat: podDraft.podLat,
                courierLng: podDraft.podLng,
                targetLat: targetCoords?.latitude,
                targetLng: targetCoords?.longitude,
              });

              const waTargetPhone =
                claim.status === "picked_up"
                  ? (claim.recipient?.phone ?? claim.donor?.phone ?? null)
                  : (claim.donor?.phone ?? claim.recipient?.phone ?? null);
              const waTargetName =
                claim.status === "picked_up"
                  ? (claim.recipient?.organization_name ?? claim.recipient?.full_name ?? null)
                  : (claim.donor?.organization_name ?? claim.donor?.full_name ?? null);
              const whatsappUrl = claim.listing
                ? buildWhatsAppCoordinationUrl({
                    phone: waTargetPhone,
                    allowPhoneFallback: true,
                    handoverCode: claim.handover_code || draft.handoverCode,
                    trackingFallbackRef: `PR-${claim.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`,
                    foodTitle: claim.listing.title,
                    pickupAddress:
                      claim.status === "picked_up" && claim.recipient?.address
                        ? claim.recipient.address
                        : claim.listing.pickup_address,
                    safeUntil: claim.listing.safe_until,
                    latitude:
                      claim.status === "picked_up" && typeof claim.recipient?.latitude === "number"
                        ? claim.recipient.latitude
                        : claim.listing.latitude,
                    longitude:
                      claim.status === "picked_up" && typeof claim.recipient?.longitude === "number"
                        ? claim.recipient.longitude
                        : claim.listing.longitude,
                    portions: claim.claimed_portions,
                    counterpartyName: waTargetName,
                    locale,
                  })
                : null;

              return (
                <Card key={claim.id} className="min-w-0 border-brand/30">
                  <CardHeader className="border-b border-border pb-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="brand" className="font-mono uppercase tracking-wider">
                            {dict.common.claimStatuses[claim.status]}
                          </Badge>
                          <span className="font-mono text-xs text-ink-secondary">
                            {claim.claimed_portions} {dict.common.portionsUnit}
                          </span>
                        </div>
                        <CardTitle>
                          {claim.listing?.title ?? dict.deliveries.activeFallbackTitle}
                        </CardTitle>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {claim.listing ? (
                          <LiveCountdownBadge
                            safeUntil={claim.listing.safe_until}
                            onExpire={() => handleClaimExpire(claim.id)}
                            size="md"
                          />
                        ) : null}
                        {whatsappUrl ? (
                          <Button asChild variant="outline" size="sm">
                            <a
                              href={whatsappUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`courier-whatsapp-btn-${claim.id}`}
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
                      </div>
                    </div>

                    {/* 4-Stage Courier Progress Stepper */}
                    <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {COURIER_STAGES.map((stage, idx) => {
                        const completed = idx <= stageIndex;
                        return (
                          <div
                            key={stage}
                            className={cn(
                              "flex min-w-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium",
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
                            <span className="truncate">{dict.claims.steps[stage]}</span>
                          </div>
                        );
                      })}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5 p-5">
                    {/* Route Summary */}
                    <div className="grid gap-3 rounded-lg border border-border bg-subtle p-3.5 sm:grid-cols-2">
                      <div className="min-w-0 space-y-1">
                        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                          {dict.deliveries.pickupFromDonor}
                        </p>
                        <p className="text-sm font-semibold text-ink-primary">
                          {claim.donor?.organization_name ??
                            claim.donor?.full_name ??
                            dict.deliveries.donorFallback}
                        </p>
                        <p className="flex items-start gap-1.5 text-xs text-ink-secondary">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                          <span className="break-words">{claim.listing?.pickup_address}</span>
                        </p>
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                          {dict.deliveries.deliverToRecipient}
                        </p>
                        <p className="text-sm font-semibold text-ink-primary">
                          {claim.recipient?.organization_name ??
                            claim.recipient?.full_name ??
                            dict.deliveries.recipientFallback}
                        </p>
                        <p className="break-words text-xs text-ink-secondary">
                          {claim.recipient?.address ?? dict.deliveries.coordinateRecipient}
                        </p>
                      </div>
                    </div>

                    {/* OSRM Route Polyline & ETA Panel */}
                    {routeEndpoints ? (
                      <CourierRoutePanel
                        origin={routeEndpoints.origin}
                        destination={routeEndpoints.destination}
                        originLabel={claim.donor?.organization_name ?? dict.routing.originPinLabel}
                        destinationLabel={
                          claim.recipient?.organization_name ?? dict.routing.destPinLabel
                        }
                      />
                    ) : null}

                    {claim.status === "en_route" ? (
                      <>
                        {/* Mandatory Food Safety Checklist */}
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                              <ShieldCheck className="h-4 w-4 text-brand" strokeWidth={1.75} />
                              {dict.deliveries.safetyChecklistTitle}
                            </p>
                            <span className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider text-ink-secondary">
                              <Thermometer className="h-3.5 w-3.5" strokeWidth={1.75} />
                              {dict.common.storageShort[storageType]}
                            </span>
                          </div>

                          <div className="space-y-2">
                            <SafetyToggleRow
                              id={`pack-${claim.id}`}
                              checked={draft.packaging_intact}
                              disabled={isExpiredNow}
                              onToggle={() =>
                                updateDraft(claim.id, {
                                  packaging_intact: !draft.packaging_intact,
                                })
                              }
                              title={dict.deliveries.check1Title}
                              description={dict.deliveries.check1Desc}
                            />
                            <SafetyToggleRow
                              id={`odor-${claim.id}`}
                              checked={draft.no_spoilage_odor}
                              disabled={isExpiredNow}
                              onToggle={() =>
                                updateDraft(claim.id, {
                                  no_spoilage_odor: !draft.no_spoilage_odor,
                                })
                              }
                              title={dict.deliveries.check2Title}
                              description={dict.deliveries.check2Desc}
                            />
                            <SafetyToggleRow
                              id={`temp-${claim.id}`}
                              checked={draft.temperature_verified}
                              disabled={isExpiredNow}
                              onToggle={() =>
                                updateDraft(claim.id, {
                                  temperature_verified: !draft.temperature_verified,
                                })
                              }
                              title={dict.deliveries.check3Title}
                              description={dict.common.storageGuidance[storageType]}
                            />
                          </div>

                          <div className="space-y-1.5">
                            <Label htmlFor={`notes-${claim.id}`} className="text-xs">
                              {dict.deliveries.notesLabel}
                            </Label>
                            <Input
                              id={`notes-${claim.id}`}
                              value={draft.notes}
                              disabled={isExpiredNow}
                              onChange={(event) =>
                                updateDraft(claim.id, { notes: event.target.value })
                              }
                              placeholder={dict.deliveries.notesPlaceholder}
                            />
                          </div>
                        </div>

                        {/* QR Modal + 6-char Handover Verification */}
                        <QrScannerInput
                          id={`code-${claim.id}`}
                          value={draft.handoverCode}
                          disabled={isExpiredNow}
                          onChange={(value) => updateDraft(claim.id, { handoverCode: value })}
                        />

                        {isExpiredNow ? (
                          <div
                            role="alert"
                            className="rounded-md border border-status-critical/40 bg-status-criticalTint px-3 py-2.5 text-xs font-medium text-status-criticalInk"
                          >
                            {dict.deliveries.expiredHardLock}
                          </div>
                        ) : null}

                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            className="flex-1"
                            disabled={demoMode || !canConfirmPickup || transitionMutation.isPending}
                            onClick={() => {
                              const checklist: SafetyChecklist = {
                                packaging_intact: draft.packaging_intact,
                                no_spoilage_odor: draft.no_spoilage_odor,
                                temperature_verified: draft.temperature_verified,
                                allergen_labeled: draft.allergen_labeled,
                                ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
                              };
                              transitionMutation.mutate({
                                claimId: claim.id,
                                payload: {
                                  action: "pickup",
                                  handoverCode: draft.handoverCode,
                                  safetyChecklist: checklist,
                                },
                              });
                            }}
                          >
                            {transitionMutation.isPending ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                                {dict.deliveries.verifyingHandover}
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                                {dict.deliveries.confirmSafePickup}
                              </>
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            disabled={demoMode || transitionMutation.isPending}
                            onClick={() =>
                              transitionMutation.mutate({
                                claimId: claim.id,
                                payload: {
                                  action: "cancel",
                                  reason: dict.deliveries.releaseReason,
                                },
                              })
                            }
                          >
                            <Ban className="h-4 w-4" strokeWidth={1.75} />
                            {dict.deliveries.releaseBtn}
                          </Button>
                        </div>
                      </>
                    ) : (
                      /* Picked Up -> Geofenced Proof of Delivery (POD) & Delivery Confirmation */
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-brand/25 bg-brand-mint px-3.5 py-2.5 text-xs font-medium text-brand">
                          <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          <span>{dict.deliveries.readyForDropoff}</span>
                        </div>

                        {/* Geofenced POD Upload & GPS Verification Card */}
                        <div
                          data-testid={`pod-section-${claim.id}`}
                          className="space-y-3 rounded-lg border border-border bg-subtle/50 p-4"
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-ink-primary">
                                {dict.pod.sectionTitle}
                              </p>
                              <p className="mt-0.5 text-xs text-ink-secondary">
                                {dict.pod.sectionDesc}
                              </p>
                            </div>
                            <Badge
                              data-testid={`pod-geofence-badge-${claim.id}`}
                              variant={
                                podEval.status === "verified"
                                  ? "ok"
                                  : podEval.status === "outside_radius"
                                    ? "urgent"
                                    : "default"
                              }
                              className="shrink-0 font-mono text-xs"
                            >
                              {podEval.status === "verified"
                                ? dict.pod.badgeVerified
                                : podEval.status === "outside_radius"
                                  ? dict.pod.badgeOutsideRadius
                                  : dict.pod.badgeUnverified}
                            </Badge>
                          </div>

                          <input
                            ref={(node) => {
                              if (node) {
                                podFileRefs.current.set(claim.id, node);
                              } else {
                                podFileRefs.current.delete(claim.id);
                              }
                            }}
                            data-testid={`pod-photo-input-${claim.id}`}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            aria-label={dict.pod.uploadPhotoBtn}
                            className="sr-only"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (file) {
                                void handlePodPhotoUpload(claim.id, file);
                              }
                              event.target.value = "";
                            }}
                          />

                          {podDraft.photoUrl || podDraft.localPreviewUrl ? (
                            <div className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-surface p-2.5">
                              <div className="relative h-16 w-20 shrink-0 overflow-hidden rounded-sm border border-border bg-subtle">
                                <Image
                                  src={podDraft.photoUrl || podDraft.localPreviewUrl || ""}
                                  alt={dict.pod.photoUploaded}
                                  fill
                                  unoptimized
                                  className="object-cover"
                                />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <p className="text-xs font-semibold text-brand">
                                  {dict.pod.photoUploaded}
                                </p>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  disabled={podDraft.uploadingPhoto}
                                  onClick={() => podFileRefs.current.get(claim.id)?.click()}
                                >
                                  <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  {dict.pod.replacePhotoBtn}
                                </Button>
                              </div>
                            </div>
                          ) : null}

                          <div className="flex flex-wrap gap-2">
                            {!podDraft.photoUrl && !podDraft.localPreviewUrl ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                data-testid={`pod-upload-btn-${claim.id}`}
                                disabled={podDraft.uploadingPhoto}
                                onClick={() => podFileRefs.current.get(claim.id)?.click()}
                              >
                                {podDraft.uploadingPhoto ? (
                                  <>
                                    <Loader2
                                      className="h-3.5 w-3.5 animate-spin"
                                      strokeWidth={1.75}
                                    />
                                    {dict.pod.uploadingPhoto}
                                  </>
                                ) : (
                                  <>
                                    <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />
                                    {dict.pod.uploadPhotoBtn}
                                  </>
                                )}
                              </Button>
                            ) : null}

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              data-testid={`pod-gps-btn-${claim.id}`}
                              disabled={podDraft.capturingGps}
                              onClick={() => capturePodGps(claim.id)}
                            >
                              {podDraft.capturingGps ? (
                                <>
                                  <Loader2
                                    className="h-3.5 w-3.5 animate-spin"
                                    strokeWidth={1.75}
                                  />
                                  {dict.pod.capturingGps}
                                </>
                              ) : (
                                <>
                                  <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  {dict.pod.captureGpsBtn}
                                </>
                              )}
                            </Button>

                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                updatePodDraft(claim.id, {
                                  manualCoordsOpen: !podDraft.manualCoordsOpen,
                                })
                              }
                            >
                              {dict.pod.manualCoordsToggle}
                            </Button>
                          </div>

                          {podEval.distanceMeters !== null ? (
                            <p className="font-mono text-xs text-ink-primary tabular-nums">
                              {dict.pod.distanceFromTarget}{" "}
                              <span
                                className={cn(
                                  "font-bold",
                                  podEval.verified ? "text-status-ok" : "text-status-urgentInk",
                                )}
                              >
                                {formatPodDistance(podEval.distanceMeters)}
                              </span>{" "}
                              ({podDraft.podLat?.toFixed(5)}, {podDraft.podLng?.toFixed(5)})
                            </p>
                          ) : null}

                          {podDraft.gpsMessage ? (
                            <p className="text-xs text-status-urgentInk">{podDraft.gpsMessage}</p>
                          ) : null}

                          {podDraft.uploadError ? (
                            <p className="text-xs text-status-critical">{podDraft.uploadError}</p>
                          ) : null}

                          {podDraft.manualCoordsOpen ? (
                            <div className="grid gap-2 pt-1 sm:grid-cols-2">
                              <div className="space-y-1">
                                <Label htmlFor={`pod-lat-${claim.id}`} className="text-xs">
                                  {dict.donor.latitudeLabel}
                                </Label>
                                <Input
                                  id={`pod-lat-${claim.id}`}
                                  type="number"
                                  step="0.000001"
                                  className="font-mono text-xs"
                                  value={podDraft.manualLatText}
                                  onChange={(event) => {
                                    const val = event.target.value;
                                    const num = Number(val);
                                    updatePodDraft(claim.id, {
                                      manualLatText: val,
                                      podLat:
                                        val.trim() !== "" && Number.isFinite(num) ? num : null,
                                    });
                                  }}
                                />
                              </div>
                              <div className="space-y-1">
                                <Label htmlFor={`pod-lng-${claim.id}`} className="text-xs">
                                  {dict.donor.longitudeLabel}
                                </Label>
                                <Input
                                  id={`pod-lng-${claim.id}`}
                                  type="number"
                                  step="0.000001"
                                  className="font-mono text-xs"
                                  value={podDraft.manualLngText}
                                  onChange={(event) => {
                                    const val = event.target.value;
                                    const num = Number(val);
                                    updatePodDraft(claim.id, {
                                      manualLngText: val,
                                      podLng:
                                        val.trim() !== "" && Number.isFinite(num) ? num : null,
                                    });
                                  }}
                                />
                              </div>
                            </div>
                          ) : null}
                        </div>

                        <Button
                          type="button"
                          className="w-full"
                          disabled={
                            demoMode || podDraft.uploadingPhoto || transitionMutation.isPending
                          }
                          onClick={() => {
                            const hasCoords = podDraft.podLat !== null && podDraft.podLng !== null;
                            transitionMutation.mutate({
                              claimId: claim.id,
                              payload: {
                                action: "deliver",
                                ...(podDraft.photoUrl ? { photoUrl: podDraft.photoUrl } : {}),
                                ...(hasCoords
                                  ? {
                                      podLat: podDraft.podLat,
                                      podLng: podDraft.podLng,
                                    }
                                  : {}),
                              },
                            });
                          }}
                        >
                          {transitionMutation.isPending ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
                              {dict.deliveries.recordingDelivery}
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                              {dict.deliveries.confirmDeliveryBtn}
                            </>
                          )}
                        </Button>
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Available Pickup Queue */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold tracking-tight text-ink-primary">
          {dict.deliveries.availableHeading} ({availablePickups.length})
        </h2>

        {!demoMode && availableQuery.isLoading ? (
          <RescueFeedSkeleton rows={3} />
        ) : !demoMode && availableQuery.isError ? (
          <OperationalErrorState
            message={
              availableQuery.error instanceof Error
                ? availableQuery.error.message
                : dict.deliveries.availableLoadError
            }
            onRetry={() => void availableQuery.refetch()}
          />
        ) : availablePickups.length === 0 ? (
          <ActionableEmptyState
            title={dict.deliveries.availableEmptyTitle}
            description={dict.deliveries.availableEmptyDesc}
            actionLabel={dict.deliveries.availableEmptyAction}
            actionHref="/dashboard/rescue"
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {availablePickups.map((claim) => {
              const isExpiredNow =
                Boolean(expiredClaimIds[claim.id]) ||
                (claim.listing ? claim.listing.remaining_ms <= 0 : false);
              const whatsappUrl = claim.listing
                ? buildWhatsAppCoordinationUrl({
                    phone: claim.donor?.phone ?? claim.recipient?.phone ?? null,
                    allowPhoneFallback: true,
                    handoverCode: claim.handover_code,
                    trackingFallbackRef: `PR-${claim.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`,
                    foodTitle: claim.listing.title,
                    pickupAddress: claim.listing.pickup_address,
                    safeUntil: claim.listing.safe_until,
                    latitude: claim.listing.latitude,
                    longitude: claim.listing.longitude,
                    portions: claim.claimed_portions,
                    counterpartyName: claim.donor?.organization_name ?? claim.donor?.full_name,
                    locale,
                  })
                : null;

              return (
                <Card key={claim.id} className="min-w-0">
                  <CardContent className="space-y-3.5 p-5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <h3 className="break-words text-base font-semibold tracking-tight text-ink-primary">
                          {claim.listing?.title ?? dict.deliveries.claimedFallbackTitle}
                        </h3>
                        <p className="text-xs text-ink-secondary">
                          {claim.donor?.organization_name ??
                            claim.donor?.full_name ??
                            dict.common.roles.donor}{" "}
                          →{" "}
                          {claim.recipient?.organization_name ??
                            claim.recipient?.full_name ??
                            dict.common.roles.recipient}
                        </p>
                      </div>
                      {claim.listing ? (
                        <LiveCountdownBadge
                          safeUntil={claim.listing.safe_until}
                          onExpire={() => handleClaimExpire(claim.id)}
                        />
                      ) : null}
                    </div>

                    <p className="flex items-start gap-1.5 text-xs text-ink-secondary">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                      <span className="break-words">{claim.listing?.pickup_address}</span>
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {claim.claimed_portions} {dict.common.portionsUnit} (
                        {claim.listing ? `${claim.listing.weight_kg.toFixed(1)} kg` : "—"})
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {whatsappUrl ? (
                          <Button asChild variant="outline" size="sm">
                            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer">
                              <MessageCircle
                                className="h-3.5 w-3.5 text-brand"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              {dict.whatsapp.coordinateBtn}
                            </a>
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          size="sm"
                          disabled={demoMode || isExpiredNow || transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              claimId: claim.id,
                              payload: { action: "assign_courier" },
                            })
                          }
                        >
                          <Truck className="h-3.5 w-3.5" strokeWidth={1.75} />
                          {isExpiredNow
                            ? dict.deliveries.expiredBadge
                            : dict.deliveries.acceptPickup}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* Completed Delivery Log */}
      {completedDeliveries.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-ink-secondary">
            {dict.deliveries.completedHeading} ({completedDeliveries.length})
          </h2>
          <Card>
            <CardContent className="divide-y divide-border p-4">
              {completedDeliveries.map((claim) => {
                const hasPodDistance =
                  typeof claim.pod_distance_m === "number" && Number.isFinite(claim.pod_distance_m);

                return (
                  <div
                    key={claim.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-primary">
                        {claim.listing?.title ?? dict.deliveries.deliveredFallbackTitle}
                      </p>
                      <p className="text-ink-secondary">
                        {dict.deliveries.toPrefix}{" "}
                        {claim.recipient?.organization_name ??
                          claim.recipient?.full_name ??
                          dict.common.roles.recipient}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono">
                      <span>
                        {claim.claimed_portions} {dict.common.portionsUnit}
                      </span>
                      {hasPodDistance ? (
                        <Badge
                          variant={claim.pod_geofence_verified ? "ok" : "urgent"}
                          className="text-xs"
                        >
                          {claim.pod_geofence_verified
                            ? dict.pod.badgeVerified
                            : dict.pod.badgeOutsideRadius}{" "}
                          ({formatPodDistance(claim.pod_distance_m)})
                        </Badge>
                      ) : null}
                      <Badge variant="ok" className="uppercase tracking-wider">
                        {dict.common.claimStatuses.delivered}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
