"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Thermometer,
  Truck,
} from "lucide-react";
import { useCallback, useState } from "react";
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
import { validateSafetyChecklistComplete } from "@/lib/domain/handover";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { ClaimTransitionInput } from "@/lib/validators/claim";
import type { EnrichedClaim } from "@/services/claims";
import type { SafetyChecklist } from "@/types/database";

interface PickupFormDraft {
  handoverCode: string;
  packaging_intact: boolean;
  no_spoilage_odor: boolean;
  temperature_verified: boolean;
  allergen_labeled: boolean;
  notes: string;
}

const DEFAULT_PICKUP_DRAFT: PickupFormDraft = {
  handoverCode: "",
  packaging_intact: false,
  no_spoilage_odor: false,
  temperature_verified: false,
  allergen_labeled: true,
  notes: "",
};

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
          "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border",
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

export function CourierDeliveriesView() {
  const { dict } = useI18n();
  const queryClient = useQueryClient();
  const [drafts, setDrafts] = useState<Record<string, PickupFormDraft>>({});
  const [expiredClaimIds, setExpiredClaimIds] = useState<Record<string, true>>({});
  const [transitionError, setTransitionError] = useState<string | null>(null);

  const availableQuery = useQuery({
    queryKey: ["claims", "available_pickups"],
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
    refetchInterval: 20_000,
  });

  const myDeliveriesQuery = useQuery({
    queryKey: ["claims", "mine"],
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
    refetchInterval: 20_000,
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

  const activeDeliveries = (myDeliveriesQuery.data ?? []).filter(
    (claim) => claim.status === "en_route" || claim.status === "picked_up",
  );
  const completedDeliveries = (myDeliveriesQuery.data ?? []).filter(
    (claim) => claim.status === "delivered",
  );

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
      </div>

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

        {myDeliveriesQuery.isLoading ? (
          <RescueFeedSkeleton rows={2} />
        ) : myDeliveriesQuery.isError ? (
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

              return (
                <Card key={claim.id} className="min-w-0 border-brand/30">
                  <CardHeader className="border-b border-border pb-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="brand" className="font-mono uppercase">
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
                      {claim.listing ? (
                        <LiveCountdownBadge
                          safeUntil={claim.listing.safe_until}
                          onExpire={() => handleClaimExpire(claim.id)}
                          size="md"
                        />
                      ) : null}
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-5 p-5">
                    {/* Route Summary */}
                    <div className="grid gap-3 rounded-lg border border-border bg-subtle p-3.5 sm:grid-cols-2">
                      <div className="min-w-0 space-y-1">
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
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
                        <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-secondary">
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

                    {claim.status === "en_route" ? (
                      <>
                        {/* Mandatory Food Safety Checklist */}
                        <div className="space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink-primary">
                              <ShieldCheck className="h-4 w-4 text-brand" strokeWidth={1.75} />
                              {dict.deliveries.safetyChecklistTitle}
                            </p>
                            <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase text-ink-secondary">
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

                        {/* QR / 6-char Handover Verification */}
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
                            disabled={!canConfirmPickup || transitionMutation.isPending}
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
                            disabled={transitionMutation.isPending}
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
                      /* Picked Up -> Ready for Delivery Confirmation */
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-2 rounded-md border border-brand/25 bg-brand-mint px-3.5 py-2.5 text-xs font-medium text-brand">
                          <ShieldCheck className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                          <span>{dict.deliveries.readyForDropoff}</span>
                        </div>
                        <Button
                          type="button"
                          className="w-full"
                          disabled={transitionMutation.isPending}
                          onClick={() =>
                            transitionMutation.mutate({
                              claimId: claim.id,
                              payload: { action: "deliver" },
                            })
                          }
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
          {dict.deliveries.availableHeading} ({availableQuery.data?.length ?? 0})
        </h2>

        {availableQuery.isLoading ? (
          <RescueFeedSkeleton rows={3} />
        ) : availableQuery.isError ? (
          <OperationalErrorState
            message={
              availableQuery.error instanceof Error
                ? availableQuery.error.message
                : dict.deliveries.availableLoadError
            }
            onRetry={() => void availableQuery.refetch()}
          />
        ) : (availableQuery.data ?? []).length === 0 ? (
          <ActionableEmptyState
            title={dict.deliveries.availableEmptyTitle}
            description={dict.deliveries.availableEmptyDesc}
            actionLabel={dict.deliveries.availableEmptyAction}
            actionHref="/dashboard/rescue"
          />
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {(availableQuery.data ?? []).map((claim) => {
              const isExpiredNow =
                Boolean(expiredClaimIds[claim.id]) ||
                (claim.listing ? claim.listing.remaining_ms <= 0 : false);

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

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                      <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {claim.claimed_portions} {dict.common.portionsUnit} (
                        {claim.listing ? `${claim.listing.weight_kg.toFixed(1)} kg` : "—"})
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        disabled={isExpiredNow || transitionMutation.isPending}
                        onClick={() =>
                          transitionMutation.mutate({
                            claimId: claim.id,
                            payload: { action: "assign_courier" },
                          })
                        }
                      >
                        <Truck className="h-3.5 w-3.5" strokeWidth={1.75} />
                        {isExpiredNow ? dict.deliveries.expiredBadge : dict.deliveries.acceptPickup}
                      </Button>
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
              {completedDeliveries.map((claim) => (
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
                  <div className="flex items-center gap-2 font-mono">
                    <span>
                      {claim.claimed_portions} {dict.common.portionsUnit}
                    </span>
                    <Badge variant="ok" className="uppercase">
                      {dict.common.claimStatuses.delivered}
                    </Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </section>
      ) : null}
    </div>
  );
}
