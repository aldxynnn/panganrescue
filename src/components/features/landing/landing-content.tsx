"use client";

import { ArrowRight, BarChart3, MapPin } from "lucide-react";
import Link from "next/link";
import { LiveRescuePreview } from "@/components/features/landing/live-rescue-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatImpactMetric } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { NearbySurplusListing } from "@/services/matching";
import type { PublicImpactTotals } from "@/types/database";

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

  const telemetryItems = [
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
    <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 space-y-10 px-4 py-8 sm:px-6 sm:py-12">
      {/* Editorial Dispatch Hero + Hairline Telemetry Ledger */}
      <section className="space-y-8">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="min-w-0 max-w-2xl space-y-3">
            <p className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-brand">
              <span className="h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
              <span>{dict.landing.heroBadge}</span>
            </p>
            <h1 className="font-display text-3xl font-semibold leading-[1.12] tracking-tight text-ink-primary sm:text-4xl">
              {dict.landing.heroTitle}
            </h1>
            <p className="max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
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

        {/* Architectural Hairline Telemetry Strip (No Floating Card Soup) */}
        <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0">
          {telemetryItems.map((item, idx) => (
            <div
              key={item.key}
              className={`min-w-0 p-4 sm:p-5 ${idx % 2 === 1 ? "border-l border-border lg:border-l-0" : ""}`}
            >
              <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
              <div className="mt-2 flex flex-wrap items-baseline gap-2">
                <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
                  {item.value}
                </span>
                {item.accent ? (
                  <Badge variant="terracotta" className="font-mono text-xs">
                    {item.unit}
                  </Badge>
                ) : (
                  <span className="font-mono text-xs text-ink-secondary">{item.unit}</span>
                )}
              </div>
            </div>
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

      {/* Editorial Numbered Operational Flow (Flat Hairlines, Zero Icon-Card Cliché) */}
      <section
        aria-label={dict.landing.workflowAria}
        className="border-t border-border pt-8 sm:pt-10"
      >
        <div className="grid gap-8 md:grid-cols-3 md:gap-10">
          {dict.landing.steps.map((item, idx) => (
            <div key={item.step} className="min-w-0 space-y-2.5">
              <div className="flex items-center gap-3">
                <span
                  className={
                    idx === 0
                      ? "font-mono text-xs font-semibold uppercase tracking-wider text-brand-terracotta"
                      : "font-mono text-xs font-semibold uppercase tracking-wider text-brand"
                  }
                >
                  {dict.landing.stepPrefix} {item.step}
                </span>
                <span className="h-px flex-1 bg-border" aria-hidden="true" />
              </div>
              <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                {item.title}
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary">{item.detail}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
