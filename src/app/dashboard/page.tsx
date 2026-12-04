import { ArrowRight, MapPin, Package, PlusCircle, Truck } from "lucide-react";
import Link from "next/link";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import { ActionableEmptyState } from "@/components/features/states/async-states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageUser } from "@/lib/auth/page-guard";
import { resolveExpiryStatus } from "@/lib/domain/expiry";
import { summarizeImpactEvents } from "@/lib/domain/impact";
import { getDictionary, getServerLocale } from "@/lib/i18n/server";
import type { Dictionary } from "@/lib/i18n/types";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

function getRolePrimaryCta(
  role: UserRole | undefined,
  dict: Dictionary,
): {
  href: string;
  label: string;
  kind: "donor" | "courier" | "recipient";
} {
  if (role === "donor") {
    return { href: "/dashboard/listings/new", label: dict.dashboard.ctaDonor, kind: "donor" };
  }
  if (role === "courier") {
    return { href: "/dashboard/deliveries", label: dict.dashboard.ctaCourier, kind: "courier" };
  }
  return { href: "/dashboard/rescue", label: dict.dashboard.ctaRecipient, kind: "recipient" };
}

export default async function DashboardPage() {
  const [locale, { profile, supabase }] = await Promise.all([
    getServerLocale(),
    requirePageUser("/login"),
  ]);
  const dict = getDictionary(locale);

  const [{ data: listings }, { data: impactEvents }] = await Promise.all([
    supabase
      .from("surplus_listings")
      .select(
        "id, title, storage_type, quantity_portions, weight_kg, safe_until, status, pickup_address",
      )
      .in("status", ["available", "urgent"])
      .order("safe_until", { ascending: true })
      .limit(12),
    supabase.from("impact_events").select("weight_kg, portions, co2_saved_kg").limit(200),
  ]);

  const impact = summarizeImpactEvents(impactEvents ?? []);
  const now = new Date();
  const nowIso = now.toISOString();
  const activeListings = (listings ?? []).filter(
    (item) => resolveExpiryStatus(item.status, item.safe_until, now) !== "expired",
  );
  const role: UserRole = profile?.role ?? "recipient";
  const primaryCta = getRolePrimaryCta(profile?.role, dict);

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
            {dict.common.roles[role]} · {dict.dashboard.workspaceSuffix}
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary">
            {dict.dashboard.overviewTitle}
          </h1>
        </div>
        <Button asChild className="shrink-0">
          <Link href={primaryCta.href}>
            {primaryCta.kind === "donor" ? (
              <PlusCircle className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : primaryCta.kind === "courier" ? (
              <Truck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            {primaryCta.label}
          </Link>
        </Button>
      </div>

      {/* Telemetry Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="min-w-0">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              {dict.dashboard.kpiActiveListings}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-ink-primary tabular-nums">
              {activeListings.length}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              {dict.dashboard.kpiCompletedRescues}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-ink-primary tabular-nums">
              {impact.rescueCount}
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              {dict.dashboard.kpiSurplusRescued}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-ink-primary tabular-nums">
              {impact.totalWeightKg.toFixed(1)} kg
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardContent className="p-4">
            <p className="text-xs font-medium text-ink-secondary">
              {dict.dashboard.kpiCo2Prevented}
            </p>
            <p className="mt-1.5 font-mono text-2xl font-bold text-brand tabular-nums">
              {impact.totalCo2SavedKg.toFixed(1)} kg
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Rescue Queue */}
      <Card className="min-w-0 overflow-hidden">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
          <CardTitle>{dict.dashboard.queueTitle}</CardTitle>
          <Link
            href="/dashboard/rescue"
            className="text-xs font-semibold text-brand hover:underline"
          >
            {dict.dashboard.viewLiveFeed}
          </Link>
        </CardHeader>
        <CardContent className="p-4 sm:p-5">
          {activeListings.length === 0 ? (
            <ActionableEmptyState
              title={dict.dashboard.emptyTitle}
              description={dict.dashboard.emptyDescription}
              actionLabel={
                profile?.role === "donor"
                  ? dict.dashboard.emptyActionDonor
                  : dict.dashboard.emptyActionOther
              }
              actionHref={
                profile?.role === "donor" ? "/dashboard/listings/new" : "/dashboard/rescue"
              }
            />
          ) : (
            <div className="divide-y divide-border">
              {activeListings.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-3 py-3.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="break-words text-sm font-semibold text-ink-primary">
                        {item.title}
                      </p>
                      <span className="rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-secondary">
                        {dict.common.storageShort[item.storage_type]}
                      </span>
                    </div>
                    <p className="flex min-w-0 items-center gap-1.5 text-xs text-ink-secondary">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.pickup_address}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-ink-primary">
                    <span className="inline-flex items-center gap-1">
                      <Package
                        className="h-3.5 w-3.5 text-ink-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {item.quantity_portions} {dict.common.portionsUnit} (
                      {Number(item.weight_kg).toFixed(1)} kg)
                    </span>
                    <LiveCountdownBadge safeUntil={item.safe_until} initialNowIso={nowIso} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
