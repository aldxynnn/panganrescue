"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Gauge,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { OperationalErrorState } from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ConcurrencySimulationResult } from "@/lib/domain/concurrency-simulator";
import type { HealthResponse } from "@/lib/domain/health";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";

interface EngineeringShowcaseProps {
  initialHealth: HealthResponse;
}

export function EngineeringShowcase({ initialHealth }: EngineeringShowcaseProps) {
  const { dict } = useI18n();
  const [simResult, setSimResult] = useState<ConcurrencySimulationResult | null>(null);
  const [simError, setSimError] = useState<string | null>(null);

  const healthQuery = useQuery({
    queryKey: ["engineering", "health"],
    queryFn: async (): Promise<HealthResponse> => {
      const response = await fetch("/api/health", { cache: "no-store" });
      const json = (await response.json()) as HealthResponse & {
        error?: { message?: string };
      };
      if (!json.database || !json.features) {
        throw new Error(json.error?.message ?? dict.engineering.telemetryErrorFallback);
      }
      return json;
    },
    initialData: initialHealth,
    staleTime: 15_000,
  });

  const simMutation = useMutation({
    mutationFn: async (): Promise<ConcurrencySimulationResult> => {
      setSimError(null);
      const response = await fetch("/api/engineering/simulate-concurrency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scenario: "double_claim", holdLockMs: 40 }),
      });
      const json = (await response.json()) as ConcurrencySimulationResult & {
        error?: { message?: string };
      };
      if (!response.ok || !json.requests || !json.invariants) {
        throw new Error(json.error?.message ?? dict.engineering.simulatorErrorFallback);
      }
      return json;
    },
    onSuccess: (data) => {
      setSimResult(data);
    },
    onError: (error: Error) => {
      setSimError(error.message || dict.engineering.simulatorErrorFallback);
    },
  });

  const health = healthQuery.data;
  const dbStatusLabel =
    health.database.status === "connected"
      ? dict.engineering.dbConnected
      : health.database.status === "demo_mode"
        ? dict.engineering.dbDemoMode
        : dict.engineering.dbDegraded;

  const dbStatusVariant =
    health.database.status === "connected"
      ? "ok"
      : health.database.status === "demo_mode"
        ? "brand"
        : "critical";

  const maxTimelineMs = simResult
    ? Math.max(
        simResult.totalDurationMs,
        ...simResult.requests.map((r) => r.completedAtOffsetMs),
        1,
      )
    : 1;

  return (
    <div className="w-full min-w-0 max-w-full space-y-8">
      {/* Page Header */}
      <section className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="min-w-0 max-w-3xl space-y-2">
          <p className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            <Cpu className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.engineering.eyebrow}
          </p>
          <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            {dict.engineering.title}
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary sm:text-[15px]">
            {dict.engineering.subtitle}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <Badge
            data-testid="engineering-health-status"
            variant={health.status === "healthy" ? "ok" : "critical"}
            className="font-mono text-[11px] uppercase"
          >
            {health.status === "healthy"
              ? dict.engineering.healthStatusHealthy
              : dict.engineering.healthStatusDegraded}
          </Badge>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void healthQuery.refetch()}
            disabled={healthQuery.isFetching}
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", healthQuery.isFetching && "animate-spin")}
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {healthQuery.isFetching
              ? dict.engineering.refreshingTelemetry
              : dict.engineering.refreshTelemetry}
          </Button>
        </div>
      </section>

      {/* 1. Interactive Race Condition Simulator */}
      <section aria-labelledby="concurrency-simulator-heading" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0 max-w-2xl space-y-1">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-terracotta">
              {dict.engineering.simulatorEyebrow}
            </p>
            <h2
              id="concurrency-simulator-heading"
              className="text-xl font-bold tracking-tight text-ink-primary"
            >
              {dict.engineering.simulatorTitle}
            </h2>
            <p className="text-sm text-ink-secondary">{dict.engineering.simulatorDesc}</p>
          </div>

          <Button
            type="button"
            size="default"
            data-testid="run-concurrency-sim-btn"
            onClick={() => simMutation.mutate()}
            disabled={simMutation.isPending}
            className="min-h-[44px]"
          >
            {simMutation.isPending ? (
              <RefreshCw className="h-4 w-4 animate-spin" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            {simMutation.isPending
              ? dict.engineering.simulatorRunningBtn
              : dict.engineering.simulatorRunBtn}
          </Button>
        </div>

        <Card className="overflow-hidden">
          <CardContent className="space-y-5 p-4 sm:p-6">
            {simError ? (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-md border border-status-critical/40 bg-status-criticalTint px-4 py-3 text-xs text-status-criticalInk"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>{simError}</span>
              </div>
            ) : null}

            {!simResult ? (
              <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-dashed border-border bg-subtle/60 p-5 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-surface text-brand">
                    <Lock className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-ink-primary">
                      SELECT ... FOR UPDATE + Partial Unique Index
                    </p>
                    <p className="text-xs leading-relaxed text-ink-secondary">
                      {dict.engineering.simulatorIdleHint}
                    </p>
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-border bg-surface px-2.5 py-1 font-mono text-[11px] font-medium text-ink-secondary">
                  200 OK vs 409 Conflict
                </span>
              </div>
            ) : (
              <div className="space-y-5">
                {/* Run Telemetry Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-subtle px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="brand" className="font-mono text-[10px]">
                      {simResult.executionMode === "postgres_for_update"
                        ? dict.engineering.simModePostgres
                        : dict.engineering.simModeMutex}
                    </Badge>
                    <span className="font-mono text-[11px] text-ink-secondary tabular-nums">
                      runId: {simResult.runId.slice(0, 8)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-ink-primary tabular-nums">
                    <span>
                      {dict.engineering.simLockWaitLabel}:{" "}
                      <strong>{simResult.lockWaitMs.toFixed(1)} ms</strong>
                    </span>
                    <span>
                      {dict.engineering.simDurationLabel}:{" "}
                      <strong>{simResult.totalDurationMs.toFixed(1)} ms</strong>
                    </span>
                  </div>
                </div>

                {/* Request A vs Request B Side-by-Side Comparison */}
                <div className="grid gap-4 md:grid-cols-2">
                  {simResult.requests.map((req) => {
                    const isWinner = req.httpStatus === 200;
                    const barStartPct = Math.min(
                      90,
                      Math.max(0, (req.startedAtOffsetMs / maxTimelineMs) * 100),
                    );
                    const barWidthPct = Math.max(
                      10,
                      Math.min(100 - barStartPct, (req.durationMs / maxTimelineMs) * 100),
                    );

                    return (
                      <div
                        key={req.id}
                        data-testid={
                          req.id === "request_a" ? "sim-result-request-a" : "sim-result-request-b"
                        }
                        className={cn(
                          "space-y-3 rounded-lg border p-4",
                          isWinner
                            ? "border-status-ok/40 bg-brand-mint/50"
                            : "border-status-critical/35 bg-status-criticalTint/50",
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold uppercase tracking-wider text-ink-primary">
                              {req.label}
                            </p>
                            <p className="truncate text-xs text-ink-secondary">{req.actorLabel}</p>
                          </div>
                          <Badge
                            variant={isWinner ? "ok" : "critical"}
                            className="shrink-0 font-mono text-[11px] font-semibold"
                          >
                            {isWinner ? (
                              <CheckCircle2
                                className="mr-1 h-3 w-3"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                            ) : (
                              <XCircle
                                className="mr-1 h-3 w-3"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                            )}
                            {req.httpStatus}
                          </Badge>
                        </div>

                        <p
                          className={cn(
                            "font-mono text-xs font-semibold",
                            isWinner ? "text-brand" : "text-status-criticalInk",
                          )}
                        >
                          {req.statusLabel}
                        </p>

                        {/* Visual Lock Contention Timeline */}
                        <div className="space-y-1">
                          <div
                            className="relative h-2.5 w-full overflow-hidden rounded-full bg-surface border border-border"
                            aria-hidden="true"
                          >
                            <div
                              className={cn(
                                "absolute top-0 h-full rounded-full",
                                isWinner ? "bg-brand" : "bg-status-critical",
                              )}
                              style={{
                                left: `${barStartPct.toFixed(1)}%`,
                                width: `${barWidthPct.toFixed(1)}%`,
                              }}
                            />
                          </div>
                          <div className="flex items-center justify-between font-mono text-[11px] text-ink-secondary tabular-nums">
                            <span>
                              {dict.engineering.simLockWaitLabel}:{" "}
                              <strong className="text-ink-primary">
                                {req.lockWaitMs.toFixed(1)} ms
                              </strong>
                            </span>
                            <span>
                              {dict.engineering.simDurationLabel}:{" "}
                              <strong className="text-ink-primary">
                                {req.durationMs.toFixed(1)} ms
                              </strong>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Invariants & SQL Isolation Strategy */}
                <div
                  data-testid="sim-invariants"
                  className="grid gap-4 rounded-lg border border-border bg-subtle/50 p-4 lg:grid-cols-12"
                >
                  <div className="space-y-3 lg:col-span-5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
                        {dict.engineering.simInvariantHeading}
                      </h3>
                      <Badge
                        variant={simResult.invariants.passed ? "ok" : "critical"}
                        className="font-mono text-[10px]"
                      >
                        {simResult.invariants.passed
                          ? dict.engineering.simInvariantPassed
                          : dict.engineering.simInvariantFailed}
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-md border border-border bg-surface p-2.5 text-center">
                        <p className="text-[11px] text-ink-secondary">
                          {dict.engineering.simWinnersLabel}
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-status-ok tabular-nums">
                          {simResult.invariants.winners}
                        </p>
                      </div>
                      <div className="rounded-md border border-border bg-surface p-2.5 text-center">
                        <p className="text-[11px] text-ink-secondary">
                          {dict.engineering.simConflictsLabel}
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-brand-terracotta tabular-nums">
                          {simResult.invariants.conflicts}
                        </p>
                      </div>
                      <div className="rounded-md border border-border bg-surface p-2.5 text-center">
                        <p className="text-[11px] text-ink-secondary">
                          {dict.engineering.simDoubleClaimsLabel}
                        </p>
                        <p className="mt-1 font-mono text-lg font-bold text-ink-primary tabular-nums">
                          {simResult.invariants.doubleClaims}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2 lg:col-span-7">
                    <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
                      {dict.engineering.simStrategyLabel}
                    </p>
                    <p className="text-xs font-medium text-brand">
                      {simResult.sqlIsolationStrategy}
                    </p>
                    <div className="space-y-1.5 rounded-md border border-border bg-surface p-3 font-mono text-[11px] text-ink-primary">
                      <p className="text-[10px] uppercase tracking-wider text-ink-secondary">
                        {dict.engineering.simSqlLabel}
                      </p>
                      <p className="overflow-x-auto whitespace-pre-wrap break-words text-brand">
                        {simResult.sqlLockClause}
                      </p>
                      <p className="overflow-x-auto whitespace-pre-wrap break-words text-ink-secondary">
                        {simResult.constraintGuard}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* 2. Live System Telemetry */}
      <section
        data-testid="engineering-telemetry-section"
        aria-labelledby="live-telemetry-heading"
        className="space-y-4"
      >
        <div className="space-y-1">
          <h2
            id="live-telemetry-heading"
            className="text-xl font-bold tracking-tight text-ink-primary"
          >
            {dict.engineering.telemetrySectionTitle}
          </h2>
          <p className="text-sm text-ink-secondary">{dict.engineering.telemetrySectionDesc}</p>
        </div>

        {healthQuery.isError ? (
          <OperationalErrorState
            message={
              healthQuery.error instanceof Error
                ? healthQuery.error.message
                : dict.engineering.telemetryErrorFallback
            }
            onRetry={() => void healthQuery.refetch()}
          />
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span>{dict.engineering.kpiDbStatus}</span>
                    <Database
                      className="h-4 w-4 text-brand"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </div>
                  <Badge variant={dbStatusVariant} className="font-mono text-[11px]">
                    {dbStatusLabel}
                  </Badge>
                  <p className="font-mono text-[11px] text-ink-secondary">
                    source: {health.database.source}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span>{dict.engineering.kpiPostgisLatency}</span>
                    <Gauge className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <p
                    data-testid="engineering-postgis-latency"
                    className="font-mono text-2xl font-bold text-ink-primary tabular-nums"
                  >
                    {health.database.postgisLatencyMs !== null
                      ? `${health.database.postgisLatencyMs.toFixed(1)} ms`
                      : "—"}
                  </p>
                  <p className="font-mono text-[11px] text-ink-secondary">
                    PostGIS ST_DWithin · SRID 4326
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span>{dict.engineering.kpiActiveListings}</span>
                    <Activity
                      className="h-4 w-4 text-brand"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    data-testid="engineering-active-listings"
                    className="font-mono text-2xl font-bold text-ink-primary tabular-nums"
                  >
                    {health.database.activeListingsCount}
                  </p>
                  <p className="font-mono text-[11px] text-brand-terracotta tabular-nums">
                    {health.database.activeUrgentCount} {dict.engineering.kpiUrgentSuffix}
                  </p>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="space-y-2 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs text-ink-secondary">
                    <span>{dict.engineering.kpiVerifiedRescues}</span>
                    <Clock className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <p className="font-mono text-2xl font-bold text-status-ok tabular-nums">
                    {health.database.totalVerifiedRescues}
                  </p>
                  <p className="font-mono text-[11px] text-ink-secondary tabular-nums">
                    v{health.version} · Zero-PII
                  </p>
                </CardContent>
              </Card>
            </div>

            {/* Operational Capability Status Strip */}
            <Card>
              <CardContent className="space-y-3 p-4 sm:p-5">
                <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
                  {dict.engineering.featureMatrixTitle}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-md border border-border bg-subtle/50 p-3">
                    <p className="text-xs font-semibold text-ink-primary">
                      {dict.engineering.featureCron}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                      {health.features.cronReseed.enabled
                        ? dict.engineering.featureCronConfigured
                        : dict.engineering.featureCronStandby}
                    </p>
                  </div>

                  <div className="rounded-md border border-border bg-subtle/50 p-3">
                    <p className="text-xs font-semibold text-ink-primary">
                      {dict.engineering.featureAiVision}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-ink-secondary">
                      {health.features.aiVision.mode === "gemini_live"
                        ? `${dict.engineering.featureAiGemini} (${health.features.aiVision.model})`
                        : dict.engineering.featureAiHeuristic}
                    </p>
                  </div>

                  <div className="rounded-md border border-border bg-subtle/50 p-3">
                    <p className="text-xs font-semibold text-ink-primary">
                      {dict.engineering.featureGeofencePod}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-brand tabular-nums">
                      PostGIS &lt;= {health.features.geofencePod.maxRadiusMeters} m
                    </p>
                  </div>

                  <div className="rounded-md border border-border bg-subtle/50 p-3">
                    <p className="text-xs font-semibold text-ink-primary">
                      {dict.engineering.featureAuditRls}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-brand">
                      Admin-Only RLS · Triggers Active
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </section>

      {/* 3. Defense-in-Depth Security Architecture */}
      <section
        data-testid="engineering-security-layers"
        aria-labelledby="security-layers-heading"
        className="space-y-4"
      >
        <div className="space-y-1">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.engineering.securitySectionEyebrow}
          </p>
          <h2
            id="security-layers-heading"
            className="text-xl font-bold tracking-tight text-ink-primary"
          >
            {dict.engineering.securitySectionTitle}
          </h2>
          <p className="text-sm text-ink-secondary">{dict.engineering.securitySectionDesc}</p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {dict.engineering.securityLayers.map((layer) => (
            <Card key={layer.id} className="min-w-0">
              <CardContent className="flex h-full flex-col justify-between gap-3 p-4">
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShieldCheck
                        className="h-4 w-4 shrink-0 text-brand"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <h3 className="text-sm font-semibold text-ink-primary">{layer.title}</h3>
                    </div>
                    <Badge variant="brand" className="shrink-0 font-mono text-[10px]">
                      {layer.badge}
                    </Badge>
                  </div>
                  <p className="text-xs leading-relaxed text-ink-secondary">{layer.detail}</p>
                </div>

                <div className="flex items-center gap-1.5 rounded border border-border bg-subtle px-2.5 py-1.5 font-mono text-[11px] text-ink-primary">
                  <Terminal
                    className="h-3.5 w-3.5 shrink-0 text-brand"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span className="truncate">{layer.mechanism}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
