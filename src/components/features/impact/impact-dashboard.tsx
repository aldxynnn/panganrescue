"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Leaf,
  MapPin,
  PackageCheck,
  Radio,
  Scale,
  ShieldCheck,
  Utensils,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ActionableEmptyState,
  OperationalErrorState,
} from "@/components/features/states/async-states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useRealtimeListings } from "@/hooks/use-realtime-listings";
import { formatImpactMetric } from "@/lib/domain/matching";
import { cn } from "@/lib/utils";
import { FOOD_CATEGORY_LABELS, type FoodCategory } from "@/lib/validators/listing";
import type { ImpactDataSource } from "@/services/impact";
import type { OrganizationType, PublicImpactSummary } from "@/types/database";

const ORG_TYPE_LABELS: Readonly<Record<OrganizationType, string>> = {
  street_outreach: "Street Outreach",
  orphanage: "Orphanage",
  food_bank: "Food Bank",
  hotel: "Hotel",
  bakery: "Bakery",
  restaurant: "Restaurant",
  supermarket: "Supermarket",
  individual: "Community Partner",
};

const CATEGORY_COLORS = ["#0F5132", "#15803D", "#D97706", "#34785C", "#B45309", "#6B7280"] as const;

function formatShortDate(isoDate: string): string {
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    return isoDate;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function formatDeliveredRelative(isoTimestamp: string): string {
  const ms = Date.parse(isoTimestamp);
  if (Number.isNaN(ms)) {
    return "Recently";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(ms));
}

interface TrendTooltipPayloadItem {
  value?: number;
  payload?: {
    date: string;
    weight_kg: number;
    portions: number;
    co2_saved_kg: number;
    rescues: number;
  };
}

function TrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly TrendTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const row = payload[0]?.payload;
  if (!row) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-3 text-xs shadow-sm">
      <p className="font-semibold text-ink-primary">{formatShortDate(row.date)}</p>
      <div className="mt-1.5 space-y-1 font-mono tabular-nums">
        <p className="text-brand">{row.weight_kg.toFixed(1)} kg rescued</p>
        <p className="text-ink-primary">{row.portions.toLocaleString("en-US")} portions</p>
        <p className="text-ink-secondary">{row.co2_saved_kg.toFixed(1)} kg CO2e avoided</p>
      </div>
    </div>
  );
}

interface CategoryTooltipPayloadItem {
  payload?: {
    label: string;
    weight_kg: number;
    portions: number;
    co2_saved_kg: number;
    rescues: number;
  };
}

function CategoryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: readonly CategoryTooltipPayloadItem[];
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }
  const row = payload[0]?.payload;
  if (!row) {
    return null;
  }

  return (
    <div className="rounded-lg border border-border bg-surface p-3 text-xs shadow-sm">
      <p className="font-semibold text-ink-primary">{row.label}</p>
      <div className="mt-1.5 space-y-1 font-mono tabular-nums">
        <p className="text-brand">{row.weight_kg.toFixed(1)} kg</p>
        <p className="text-ink-primary">{row.portions.toLocaleString("en-US")} portions</p>
        <p className="text-ink-secondary">{row.rescues} verified deliveries</p>
      </div>
    </div>
  );
}

interface ImpactDashboardProps {
  initialSummary: PublicImpactSummary;
  initialSource: ImpactDataSource;
}

export function ImpactDashboard({ initialSummary, initialSource }: ImpactDashboardProps) {
  const { status: realtimeStatus } = useRealtimeListings();
  const [trendMetric, setTrendMetric] = useState<"weight_kg" | "portions">("weight_kg");

  const impactQuery = useQuery({
    queryKey: ["impact", "public"],
    queryFn: async () => {
      const response = await fetch("/api/impact");
      const json = (await response.json()) as {
        summary?: PublicImpactSummary;
        source?: ImpactDataSource;
        error?: { message?: string };
      };
      if (!response.ok || !json.summary) {
        throw new Error(json.error?.message ?? "Unable to load live impact metrics.");
      }
      return {
        summary: json.summary,
        source: json.source ?? "demo",
      };
    },
    initialData: {
      summary: initialSummary,
      source: initialSource,
    },
    refetchInterval: 60_000,
  });

  const { summary, source } = impactQuery.data;

  const chartTrendData = useMemo(
    () =>
      summary.daily_trend.map((day) => ({
        ...day,
        shortDate: formatShortDate(day.date),
      })),
    [summary.daily_trend],
  );

  const chartCategoryData = useMemo(
    () =>
      summary.category_breakdown.map((entry) => ({
        ...entry,
        label: FOOD_CATEGORY_LABELS[entry.food_category as FoodCategory] ?? entry.food_category,
      })),
    [summary.category_breakdown],
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
              Public Transparency Ledger
            </span>
            <Badge
              variant={realtimeStatus === "subscribed" ? "ok" : "default"}
              className="font-mono text-[10px] uppercase"
            >
              <Radio className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              {realtimeStatus === "subscribed"
                ? "Realtime Telemetry"
                : source === "demo"
                  ? "Demo Corridor Baseline"
                  : "Verified Aggregates"}
            </Badge>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            Verified Food Rescue Impact
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-secondary">
            Every delivered rescue writes an immutable impact ledger record with category-adjusted
            CO₂e calculations. Personal contact details are stripped from public reporting.
          </p>
        </div>

        <Button asChild>
          <Link href="/rescue">
            Open Live Rescue Map
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {impactQuery.isError ? (
        <OperationalErrorState
          message={
            impactQuery.error instanceof Error
              ? impactQuery.error.message
              : "Unable to refresh public impact telemetry."
          }
          onRetry={() => void impactQuery.refetch()}
        />
      ) : null}

      {/* 4 KPI Cards (JetBrains Mono tabular-nums) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-ink-secondary">
              <span className="text-xs font-medium">Surplus Weight Rescued</span>
              <Scale className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
                {formatImpactMetric(summary.totals.total_weight_kg, "weight")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">kg</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-ink-secondary">
              <span className="text-xs font-medium">Meal Portions Delivered</span>
              <Utensils className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
                {formatImpactMetric(summary.totals.total_portions, "portions")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">porsi</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-ink-secondary">
              <span className="text-xs font-medium">CO₂e Emissions Avoided</span>
              <Leaf className="h-4 w-4 text-status-ok" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2.5 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight text-brand tabular-nums sm:text-3xl">
                {formatImpactMetric(summary.totals.total_co2_saved_kg, "co2")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">kg CO2e</span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between text-ink-secondary">
              <span className="text-xs font-medium">Completed Rescues</span>
              <PackageCheck className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
            </div>
            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
                {formatImpactMetric(summary.totals.total_rescues, "count")}
              </span>
              <Badge
                variant={summary.totals.active_urgent_count > 0 ? "urgent" : "ok"}
                className="font-mono text-[10px] tabular-nums"
              >
                {summary.totals.active_urgent_count} URGENT NOW
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* 14-Day Rescue Trend AreaChart */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2 border-b border-border pb-4">
            <div>
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                14-Day Dispatch Velocity
              </p>
              <CardTitle className="mt-0.5 text-lg">Daily Rescued Surplus Trend</CardTitle>
            </div>

            <div
              className="flex items-center gap-1 rounded-md border border-border bg-subtle p-1"
              role="group"
              aria-label="Select chart metric"
            >
              <button
                type="button"
                onClick={() => setTrendMetric("weight_kg")}
                className={cn(
                  "min-h-[34px] rounded px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "weight_kg"
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                Weight (kg)
              </button>
              <button
                type="button"
                onClick={() => setTrendMetric("portions")}
                className={cn(
                  "min-h-[34px] rounded px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "portions"
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                Portions
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {chartTrendData.length === 0 ? (
              <ActionableEmptyState
                title="No rescue trend recorded yet"
                description="Completed deliveries will automatically populate the 14-day timeline."
              />
            ) : (
              <div className="h-[280px] w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={chartTrendData}
                    margin={{ top: 10, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                    <XAxis
                      dataKey="shortDate"
                      tick={{ fontSize: 11, fill: "#4B5563" }}
                      axisLine={{ stroke: "#E5E7EB" }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: "#4B5563" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<TrendTooltip />} />
                    <Area
                      type="monotone"
                      dataKey={trendMetric}
                      stroke="#0F5132"
                      strokeWidth={2}
                      fill="#ECFDF5"
                      fillOpacity={0.95}
                      activeDot={{ r: 5, fill: "#0F5132", stroke: "#FFFFFF", strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Food Category Breakdown BarChart */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              Surplus Composition
            </p>
            <CardTitle className="mt-0.5 text-lg">Rescued Weight by Category</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-4 sm:p-5">
            {chartCategoryData.length === 0 ? (
              <ActionableEmptyState
                title="No category metrics yet"
                description="Category breakdowns appear once deliveries are confirmed."
              />
            ) : (
              <>
                <div className="h-[200px] w-full min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartCategoryData}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                      <XAxis
                        dataKey="food_category"
                        tick={{ fontSize: 10, fill: "#4B5563" }}
                        axisLine={{ stroke: "#E5E7EB" }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#4B5563" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CategoryTooltip />} />
                      <Bar dataKey="weight_kg" radius={[4, 4, 0, 0]}>
                        {chartCategoryData.map((entry, idx) => (
                          <Cell
                            key={entry.food_category}
                            fill={CATEGORY_COLORS[idx % CATEGORY_COLORS.length]}
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="divide-y divide-border border-t border-border pt-2">
                  {chartCategoryData.slice(0, 4).map((item) => (
                    <div
                      key={item.food_category}
                      className="flex items-center justify-between py-2 text-xs"
                    >
                      <span className="font-medium text-ink-primary">{item.label}</span>
                      <span className="font-mono text-ink-secondary tabular-nums">
                        {item.weight_kg.toFixed(1)} kg · {item.portions} porsi
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent Verified Rescues Feed (Anonymized) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              Anonymized Field Distribution
            </p>
            <CardTitle className="mt-0.5 text-lg">
              Recent Verified Rescues (Street Outreach, Orphanages &amp; Food Banks)
            </CardTitle>
          </div>
          <Badge variant="brand" className="hidden font-mono text-[11px] sm:inline-flex">
            <Activity className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            LAST {summary.recent_rescues.length} DELIVERIES
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          {summary.recent_rescues.length === 0 ? (
            <div className="p-6">
              <ActionableEmptyState
                title="No completed rescues yet"
                description="Once couriers or recipients confirm delivery with a handover code, verified deliveries appear here."
                actionLabel="Browse Live Surplus"
                actionHref="/rescue"
              />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {summary.recent_rescues.map((rescue) => {
                const categoryLabel =
                  FOOD_CATEGORY_LABELS[rescue.food_category as FoodCategory] ??
                  rescue.food_category;
                const orgTypeLabel =
                  ORG_TYPE_LABELS[rescue.organization_type] ?? "Community Partner";

                return (
                  <div
                    key={rescue.id}
                    className="flex flex-col justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-status-ok"
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-semibold text-ink-primary">
                          {rescue.organization_name}
                        </span>
                        <Badge
                          variant={rescue.organization_type === "street_outreach" ? "brand" : "ok"}
                          className="font-mono text-[10px] uppercase"
                        >
                          {orgTypeLabel}
                        </Badge>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-ink-secondary">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                          {rescue.area}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ShieldCheck
                            className="h-3.5 w-3.5 text-brand"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {categoryLabel}
                        </span>
                        <span className="font-mono text-[11px]">
                          {formatDeliveredRelative(rescue.delivered_at)}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                      <div className="text-right">
                        <p className="font-semibold text-ink-primary">
                          {rescue.portions.toLocaleString("en-US")} porsi
                        </p>
                        <p className="text-ink-secondary">{rescue.weight_kg.toFixed(1)} kg</p>
                      </div>
                      <Badge variant="ok" className="font-mono text-[11px] tabular-nums">
                        -{rescue.co2_saved_kg.toFixed(1)} kg CO2e
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
