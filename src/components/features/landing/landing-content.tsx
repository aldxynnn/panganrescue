"use client";

import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  MapPin,
  QrCode,
  ShieldCheck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { LiveRescuePreview } from "@/components/features/landing/live-rescue-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { formatImpactMetric } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { NearbySurplusListing } from "@/services/matching";
import type { PublicImpactTotals } from "@/types/database";

const STEP_ICONS = [UtensilsCrossed, CheckCircle2, QrCode] as const;

export interface LandingContentProps {
  totals: PublicImpactTotals;
  displayedUrgentCount: number;
  listings: readonly NearbySurplusListing[];
  listingsSource: "supabase" | "demo";
  initialNowIso: string;
}

export function LandingContent({
  totals,
  displayedUrgentCount,
  listings,
  listingsSource,
  initialNowIso,
}: LandingContentProps) {
  const { dict } = useI18n();

  const telemetryCards = [
    {
      key: "portions",
      label: dict.landing.kpiPortions,
      value: formatImpactMetric(totals.total_portions, "portions"),
      unit: dict.common.portionsUnit,
      accent: false,
    },
    {
      key: "weight",
      label: dict.landing.kpiWeight,
      value: formatImpactMetric(totals.total_weight_kg, "weight"),
      unit: "kg",
      accent: false,
    },
    {
      key: "co2",
      label: dict.landing.kpiCo2,
      value: formatImpactMetric(totals.total_co2_saved_kg, "co2"),
      unit: "kg CO2e",
      accent: false,
    },
    {
      key: "rescues",
      label: dict.landing.kpiRescues,
      value: formatImpactMetric(totals.total_rescues, "count"),
      unit: `${displayedUrgentCount} ${dict.landing.urgentActiveSuffix}`,
      accent: displayedUrgentCount > 0,
    },
  ] as const;

  return (
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 space-y-8 px-4 py-8 sm:px-6 sm:py-10">
      {/* Editorial Hero + Live Impact Telemetry */}
      <section className="space-y-6">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="min-w-0 max-w-2xl space-y-3">
            <Badge variant="brand" className="gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{dict.landing.heroBadge}</span>
            </Badge>
            <h1 className="text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
              {dict.landing.heroTitle}
            </h1>
            <p className="text-[15px] leading-relaxed text-ink-secondary">
              {dict.landing.heroLead}
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href="/rescue">
                <MapPin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {dict.landing.openLiveMap}
                <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/impact">
                <BarChart3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {dict.landing.liveImpactLedger}
              </Link>
            </Button>
          </div>
        </div>

        {/* Live / Seeded Impact Telemetry Strip */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {telemetryCards.map((item) => (
            <Card key={item.key} className="min-w-0 overflow-hidden">
              <CardContent className="p-4 sm:p-5">
                <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
                <div className="mt-2 flex flex-wrap items-baseline gap-2">
                  <span className="font-mono text-xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-2xl lg:text-3xl">
                    {item.value}
                  </span>
                  {item.accent ? (
                    <Badge variant="terracotta" className="font-mono text-[10px]">
                      {item.unit}
                    </Badge>
                  ) : (
                    <span className="font-mono text-xs text-ink-secondary">{item.unit}</span>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Interactive Corridor Map & Live Queue Preview */}
      <section aria-label={dict.landing.previewAria} className="min-w-0">
        <LiveRescuePreview
          listings={listings}
          source={listingsSource}
          initialNowIso={initialNowIso}
        />
      </section>

      {/* Concise 3-Step Operational Flow */}
      <section className="grid gap-3 md:grid-cols-3" aria-label={dict.landing.workflowAria}>
        {dict.landing.steps.map((item, idx) => {
          const Icon = STEP_ICONS[idx] ?? UtensilsCrossed;
          const isWarmStep = idx === 0;
          return (
            <Card key={item.step} className="min-w-0">
              <CardContent className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div
                    className={
                      isWarmStep
                        ? "flex h-9 w-9 items-center justify-center rounded-md border border-brand-terracotta/25 bg-brand-terracottaTint text-brand-terracotta"
                        : "flex h-9 w-9 items-center justify-center rounded-md border border-border bg-subtle text-brand"
                    }
                  >
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-ink-secondary">
                    {dict.landing.stepPrefix} {item.step}
                  </span>
                </div>
                <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{item.detail}</p>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
