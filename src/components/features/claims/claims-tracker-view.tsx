"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  MapPin,
  Package,
  RefreshCw,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { useState } from "react";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import {
  ActionableEmptyState,
  OperationalErrorState,
  RescueFeedSkeleton,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ClaimTransitionInput } from "@/lib/validators/claim";
import { cn } from "@/lib/utils";
import type { EnrichedClaim } from "@/services/claims";
import type { ClaimStatus } from "@/types/database";

const PROGRESS_STEPS: readonly { status: Exclude<ClaimStatus, "cancelled">; label: string }[] = [
  { status: "claimed", label: "Claimed" },
  { status: "en_route", label: "Courier En Route" },
  { status: "picked_up", label: "Picked Up" },
  { status: "delivered", label: "Delivered" },
];

function getStepIndex(status: ClaimStatus): number {
  if (status === "cancelled") return -1;
  return PROGRESS_STEPS.findIndex((step) => step.status === status);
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

export function ClaimsTrackerView() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const claimsQuery = useQuery({
    queryKey: ["claims", "mine"],
    queryFn: async () => {
      const response = await fetch("/api/claims?scope=mine");
      const json = (await response.json()) as {
        claims?: EnrichedClaim[];
        error?: { message?: string };
      };
      if (!response.ok || !json.claims) {
        throw new Error(json.error?.message ?? "Unable to load claims.");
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
        throw new Error(json.error?.message ?? "Unable to update claim status.");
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            Rescue Chain of Custody
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            Claim Status Tracker
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">
            Monitor courier dispatch, safety verification, handover codes, and delivery completion.
          </p>
        </div>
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
          Refresh
        </Button>
      </div>

      {actionError ? (
        <OperationalErrorState
          title="Unable to update claim"
          message={actionError}
          onRetry={() => setActionError(null)}
        />
      ) : null}

      {claimsQuery.isLoading ? (
        <RescueFeedSkeleton rows={3} />
      ) : claimsQuery.isError ? (
        <OperationalErrorState
          message={
            claimsQuery.error instanceof Error
              ? claimsQuery.error.message
              : "Failed to load claims."
          }
          onRetry={() => void claimsQuery.refetch()}
        />
      ) : (claimsQuery.data ?? []).length === 0 ? (
        <ActionableEmptyState
          title="No rescue claims yet"
          description="Browse the Live Rescue Feed to reserve urgent or available surplus food for your community."
          actionLabel="Browse Live Rescue Feed"
          actionHref="/dashboard/rescue"
        />
      ) : (
        <div className="space-y-4">
          {(claimsQuery.data ?? []).map((claim) => {
            const activeStepIndex = getStepIndex(claim.status);
            const canConfirmDelivery = claim.status === "picked_up";
            const canCancel = claim.status === "claimed" || claim.status === "en_route";

            return (
              <Card key={claim.id}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                          {claim.listing?.title ?? "Surplus Rescue Claim"}
                        </h2>
                        <Badge
                          variant={getClaimBadgeVariant(claim.status)}
                          className="font-mono uppercase"
                        >
                          {claim.status.replace("_", " ")}
                        </Badge>
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                        <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        {claim.listing?.pickup_address ?? "Pickup address pending"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {claim.listing &&
                      (claim.status === "claimed" || claim.status === "en_route") ? (
                        <LiveCountdownBadge safeUntil={claim.listing.safe_until} />
                      ) : null}
                      <span className="rounded-md border border-border bg-subtle px-2.5 py-1 font-mono text-xs font-bold text-ink-primary tabular-nums">
                        {claim.handover_code}
                      </span>
                    </div>
                  </div>

                  {/* 4-Step Progress Tracker */}
                  {claim.status !== "cancelled" ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {PROGRESS_STEPS.map((step, index) => {
                        const completed = index <= activeStepIndex;
                        return (
                          <div
                            key={step.status}
                            className={cn(
                              "flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs font-medium",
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
                            <span className="truncate">{step.label}</span>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-ink-secondary">
                    <div className="flex flex-wrap items-center gap-4">
                      <span className="inline-flex items-center gap-1 font-mono text-ink-primary">
                        <Package className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.75} />
                        {claim.claimed_portions} portions
                      </span>
                      {claim.courier ? (
                        <span className="inline-flex items-center gap-1">
                          <Truck className="h-3.5 w-3.5 text-brand" strokeWidth={1.75} />
                          Courier: {claim.courier.full_name}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1">
                          <ClipboardCheck
                            className="h-3.5 w-3.5 text-ink-secondary"
                            strokeWidth={1.75}
                          />
                          Awaiting volunteer courier pickup
                        </span>
                      )}
                      {claim.safety_checklist.packaging_intact &&
                      claim.safety_checklist.no_spoilage_odor &&
                      claim.safety_checklist.temperature_verified ? (
                        <span className="inline-flex items-center gap-1 text-status-ok">
                          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Safety Checklist Passed
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {canConfirmDelivery ? (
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
                          Confirm Receipt &amp; Delivery
                        </Button>
                      ) : null}

                      {canCancel ? (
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
                                reason: "Cancelled from recipient tracker",
                              },
                            })
                          }
                        >
                          <Ban className="h-3.5 w-3.5" strokeWidth={1.75} />
                          Cancel Claim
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
