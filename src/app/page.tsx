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
import { PublicHeader } from "@/components/features/layout/public-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { DEFAULT_SEARCH_COORDINATES, formatImpactMetric } from "@/lib/domain/matching";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchPublicImpactSummary } from "@/services/impact";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  type NearbySurplusListing,
} from "@/services/matching";

export const dynamic = "force-dynamic";

const OPERATIONAL_FLOW = [
  {
    step: "01",
    title: "Post Surplus",
    detail:
      "Verified hotels, bakeries, and supermarkets publish portions, storage tier, GPS pin, and hard safe-until cutoff.",
    icon: UtensilsCrossed,
  },
  {
    step: "02",
    title: "Atomic Claim",
    detail:
      "Street-outreach teams, orphanages, and food banks claim via PostgreSQL row locks so two teams never double-claim.",
    icon: CheckCircle2,
  },
  {
    step: "03",
    title: "QR & Safety Handover",
    detail:
      "Volunteer couriers pass the 3-point Food Safety Checklist and verify pickup/dropoff with QR handover codes.",
    icon: QrCode,
  },
] as const;

async function loadLandingData(): Promise<{
  listings: NearbySurplusListing[];
  listingsSource: "supabase" | "demo";
  isAuthenticated: boolean;
}> {
  const wideQuery = {
    lat: DEFAULT_SEARCH_COORDINATES.latitude,
    lng: DEFAULT_SEARCH_COORDINATES.longitude,
    radiusKm: 100,
  };

  if (!isSupabaseConfigured()) {
    return {
      listings: getDemoNearbySurplusListings(wideQuery),
      listingsSource: "demo",
      isAuthenticated: false,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const [{ data: userResult }, liveListings] = await Promise.all([
      supabase.auth.getUser(),
      findNearbySurplusListings(supabase, wideQuery),
    ]);

    if (liveListings.length === 0) {
      return {
        listings: getDemoNearbySurplusListings(wideQuery),
        listingsSource: "demo",
        isAuthenticated: Boolean(userResult.user),
      };
    }

    return {
      listings: liveListings,
      listingsSource: "supabase",
      isAuthenticated: Boolean(userResult.user),
    };
  } catch {
    return {
      listings: getDemoNearbySurplusListings(wideQuery),
      listingsSource: "demo",
      isAuthenticated: false,
    };
  }
}

export default async function HomePage() {
  const [impactResult, landingData] = await Promise.all([
    fetchPublicImpactSummary(),
    loadLandingData(),
  ]);

  const { totals } = impactResult.summary;
  const telemetryCards = [
    {
      label: "Portions Delivered",
      value: formatImpactMetric(totals.total_portions, "portions"),
      unit: "porsi",
    },
    {
      label: "Surplus Weight Rescued",
      value: formatImpactMetric(totals.total_weight_kg, "weight"),
      unit: "kg",
    },
    {
      label: "CO₂e Emissions Avoided",
      value: formatImpactMetric(totals.total_co2_saved_kg, "co2"),
      unit: "kg CO2e",
    },
    {
      label: "Completed Rescues",
      value: formatImpactMetric(totals.total_rescues, "count"),
      unit: `${totals.active_urgent_count} urgent active`,
    },
  ] as const;

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <PublicHeader activePath="/" isAuthenticated={landingData.isAuthenticated} />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Editorial Hero + Live Impact Telemetry */}
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl space-y-3">
              <Badge variant="brand" className="gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Verified Civic-Tech Food Rescue Dispatch
              </Badge>
              <h1 className="text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
                Redistribute safe surplus food before the clock hits zero.
              </h1>
              <p className="text-[15px] leading-relaxed text-ink-secondary">
                Real-time PostGIS radius dispatch connecting commercial kitchens in Jakarta,
                Tangerang, and Bandung with street-outreach teams, orphanages, food banks, and
                volunteer couriers.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/rescue">
                  <MapPin className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Open Live Rescue Map
                  <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/impact">
                  <BarChart3 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Live Impact Ledger
                </Link>
              </Button>
            </div>
          </div>

          {/* Live / Seeded Impact Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {telemetryCards.map((item) => (
              <Card key={item.label}>
                <CardContent className="p-4 sm:p-5">
                  <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
                  <div className="mt-2 flex flex-wrap items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
                      {item.value}
                    </span>
                    <span className="font-mono text-xs text-ink-secondary">{item.unit}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Interactive Corridor Map & Live Queue Preview */}
        <section aria-label="Interactive rescue dispatch preview">
          <LiveRescuePreview listings={landingData.listings} source={landingData.listingsSource} />
        </section>

        {/* Concise 3-Step Operational Flow */}
        <section className="grid gap-3 md:grid-cols-3" aria-label="Operational workflow">
          {OPERATIONAL_FLOW.map((item) => {
            const Icon = item.icon;
            return (
              <Card key={item.step}>
                <CardContent className="p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex h-9 w-9 items-center justify-center rounded-md border border-border bg-subtle text-brand">
                      <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </div>
                    <span className="font-mono text-xs font-semibold text-ink-secondary">
                      STEP {item.step}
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
    </div>
  );
}
