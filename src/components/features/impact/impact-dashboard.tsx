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
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Dictionary, Locale } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { FoodCategory } from "@/lib/validators/listing";
import type { ImpactDataSource } from "@/services/impact";
import type { PublicImpactSummary } from "@/types/database";

const CATEGORY_COLORS = ["#0F5132", "#15803D", "#C2410C", "#D97706", "#34785C", "#6B7280"] as const;

function formatShortDate(isoDate: string, locale: Locale): string {
  const parsed = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed)) {
    return isoDate;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(parsed));
}

function formatDeliveredRelative(isoTimestamp: string, locale: Locale, fallback: string): string {
  const ms = Date.parse(isoTimestamp);
  if (Number.isNaN(ms)) {
    return fallback;
  }
  return new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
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
  locale,
  dict,
}: {
  active?: boolean;
  payload?: readonly TrendTooltipPayloadItem[];
  locale: Locale;
  dict: Dictionary;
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
      <p className="font-semibold text-ink-primary">{formatShortDate(row.date, locale)}</p>
      <div className="mt-1.5 space-y-1 font-mono tabular-nums">
        <p className="text-brand">
          {row.weight_kg.toFixed(1)} {dict.impact.trendTooltipRescued}
        </p>
        <p className="text-ink-primary">
          {row.portions.toLocaleString("en-US")} {dict.common.portionsUnit}
        </p>
        <p className="text-ink-secondary">
          {row.co2_saved_kg.toFixed(1)} {dict.impact.trendTooltipAvoided}
        </p>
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
  dict,
}: {
  active?: boolean;
  payload?: readonly CategoryTooltipPayloadItem[];
  dict: Dictionary;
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
        <p className="text-ink-primary">
          {row.portions.toLocaleString("en-US")} {dict.common.portionsUnit}
        </p>
        <p className="text-ink-secondary">
          {row.rescues} {dict.impact.categoryTooltipDeliveries}
        </p>
      </div>
    </div>
  );
}

interface ImpactDashboardProps {
  initialSummary: PublicImpactSummary;
  initialSource: ImpactDataSource;
}

export function ImpactDashboard({ initialSummary, initialSource }: ImpactDashboardProps) {
  const { locale, dict } = useI18n();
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
        throw new Error(json.error?.message ?? dict.impact.loadErrorFallback);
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
        shortDate: formatShortDate(day.date, locale),
      })),
    [summary.daily_trend, locale],
  );

  const chartCategoryData = useMemo(
    () =>
      summary.category_breakdown.map((entry) => {
        const key = entry.food_category as FoodCategory;
        return {
          ...entry,
          label: dict.common.foodCategories[key] ?? entry.food_category,
          shortLabel: dict.common.foodCategoryShort[key] ?? entry.food_category,
        };
      }),
    [summary.category_breakdown, dict],
  );

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      {/* Page Header */}
      <div className="flex min-w-0 flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
              {dict.impact.eyebrow}
            </span>
            <Badge
              variant={realtimeStatus === "subscribed" ? "ok" : "default"}
              className="font-mono text-[10px] uppercase"
            >
              <Radio className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              {realtimeStatus === "subscribed"
                ? dict.impact.realtimeBadge
                : source === "demo"
                  ? dict.impact.demoBadge
                  : dict.impact.verifiedBadge}
            </Badge>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
            {dict.impact.title}
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-ink-secondary">
            {dict.impact.subtitle}
          </p>
        </div>

        <Button asChild className="shrink-0">
          <Link href="/rescue">
            {dict.impact.openMap}
            <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </Link>
        </Button>
      </div>

      {impactQuery.isError ? (
        <OperationalErrorState
          message={
            impactQuery.error instanceof Error
              ? impactQuery.error.message
              : dict.impact.refreshErrorFallback
          }
          onRetry={() => void impactQuery.refetch()}
        />
      ) : null}

      {/* 4 KPI Cards (JetBrains Mono tabular-nums) */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="min-w-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-ink-secondary">
              <span className="text-xs font-medium">{dict.impact.kpiWeight}</span>
              <Scale
                className="h-4 w-4 shrink-0 text-brand"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
              <span className="font-mono text-xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-2xl lg:text-3xl">
                {formatImpactMetric(summary.totals.total_weight_kg, "weight")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">kg</span>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-ink-secondary">
              <span className="text-xs font-medium">{dict.impact.kpiPortions}</span>
              <Utensils
                className="h-4 w-4 shrink-0 text-brand-terracotta"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
              <span className="font-mono text-xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-2xl lg:text-3xl">
                {formatImpactMetric(summary.totals.total_portions, "portions")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">
                {dict.common.portionsUnit}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-ink-secondary">
              <span className="text-xs font-medium">{dict.impact.kpiCo2}</span>
              <Leaf
                className="h-4 w-4 shrink-0 text-status-ok"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
              <span className="font-mono text-xl font-bold tracking-tight text-brand tabular-nums sm:text-2xl lg:text-3xl">
                {formatImpactMetric(summary.totals.total_co2_saved_kg, "co2")}
              </span>
              <span className="font-mono text-xs text-ink-secondary">kg CO2e</span>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0">
          <CardContent className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 text-ink-secondary">
              <span className="text-xs font-medium">{dict.impact.kpiRescues}</span>
              <PackageCheck
                className="h-4 w-4 shrink-0 text-brand"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <span className="font-mono text-xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-2xl lg:text-3xl">
                {formatImpactMetric(summary.totals.total_rescues, "count")}
              </span>
              <Badge
                variant={summary.totals.active_urgent_count > 0 ? "terracotta" : "ok"}
                className="font-mono text-[10px] tabular-nums"
              >
                {summary.totals.active_urgent_count} {dict.impact.urgentNowSuffix}
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Charts Grid */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-12">
        {/* 14-Day Rescue Trend AreaChart */}
        <Card className="min-w-0 overflow-hidden lg:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div className="min-w-0">
              <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
                {dict.impact.trendEyebrow}
              </p>
              <CardTitle className="mt-0.5 text-lg">{dict.impact.trendTitle}</CardTitle>
            </div>

            <div
              className="flex shrink-0 items-center gap-1 rounded-md border border-border bg-subtle p-1"
              role="group"
              aria-label={dict.impact.trendMetricAria}
            >
              <button
                type="button"
                aria-pressed={trendMetric === "weight_kg"}
                onClick={() => setTrendMetric("weight_kg")}
                className={cn(
                  "min-h-[34px] rounded px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "weight_kg"
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                {dict.impact.weightKgButton}
              </button>
              <button
                type="button"
                aria-pressed={trendMetric === "portions"}
                onClick={() => setTrendMetric("portions")}
                className={cn(
                  "min-h-[34px] rounded px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "portions"
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:text-ink-primary",
                )}
              >
                {dict.impact.portionsButton}
              </button>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {chartTrendData.length === 0 ? (
              <ActionableEmptyState
                title={dict.impact.trendEmptyTitle}
                description={dict.impact.trendEmptyDesc}
              />
            ) : (
              <div
                className="h-[280px] w-full min-w-0"
                role="img"
                aria-label={`${dict.impact.trendTitle}: ${formatImpactMetric(summary.totals.total_weight_kg, "weight")} kg, ${formatImpactMetric(summary.totals.total_portions, "portions")} ${dict.common.portionsUnit}`}
              >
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
                    <Tooltip content={<TrendTooltip locale={locale} dict={dict} />} />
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
        <Card className="min-w-0 overflow-hidden lg:col-span-5">
          <CardHeader className="border-b border-border pb-4">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              {dict.impact.categoryEyebrow}
            </p>
            <CardTitle className="mt-0.5 text-lg">{dict.impact.categoryTitle}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-4 sm:p-5">
            {chartCategoryData.length === 0 ? (
              <ActionableEmptyState
                title={dict.impact.categoryEmptyTitle}
                description={dict.impact.categoryEmptyDesc}
              />
            ) : (
              <>
                <div
                  className="h-[200px] w-full min-w-0"
                  role="img"
                  aria-label={`${dict.impact.categoryTitle}: ${chartCategoryData[0]?.label ?? ""}`}
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={chartCategoryData}
                      margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" vertical={false} />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 10, fill: "#4B5563" }}
                        axisLine={{ stroke: "#E5E7EB" }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: "#4B5563" }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CategoryTooltip dict={dict} />} />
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
                      className="flex items-center justify-between gap-2 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-ink-primary">{item.label}</span>
                      <span className="shrink-0 font-mono text-ink-secondary tabular-nums">
                        {item.weight_kg.toFixed(1)} kg · {item.portions} {dict.common.portionsUnit}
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
      <Card className="w-full min-w-0 overflow-hidden">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
          <div className="min-w-0">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-secondary">
              {dict.impact.recentEyebrow}
            </p>
            <CardTitle className="mt-0.5 text-lg">{dict.impact.recentTitle}</CardTitle>
          </div>
          <Badge variant="brand" className="hidden shrink-0 font-mono text-[11px] sm:inline-flex">
            <Activity className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {dict.impact.lastDeliveriesPrefix}
            {summary.recent_rescues.length}
            {dict.impact.lastDeliveriesSuffix}
          </Badge>
        </CardHeader>
        <CardContent className="p-0">
          {summary.recent_rescues.length === 0 ? (
            <div className="p-6">
              <ActionableEmptyState
                title={dict.impact.recentEmptyTitle}
                description={dict.impact.recentEmptyDesc}
                actionLabel={dict.impact.recentEmptyAction}
                actionHref="/rescue"
              />
            </div>
          ) : (
            <div className="divide-y divide-border">
              {summary.recent_rescues.map((rescue) => {
                const categoryLabel =
                  dict.common.foodCategories[rescue.food_category as FoodCategory] ??
                  rescue.food_category;
                const orgTypeLabel =
                  dict.common.orgTypes[rescue.organization_type] ?? dict.common.orgTypes.individual;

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
                        <span className="break-words text-sm font-semibold text-ink-primary">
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
                          {formatDeliveredRelative(
                            rescue.delivered_at,
                            locale,
                            dict.impact.recentlyFallback,
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 font-mono text-xs tabular-nums">
                      <div className="sm:text-right">
                        <p className="font-semibold text-ink-primary">
                          {rescue.portions.toLocaleString("en-US")} {dict.common.portionsUnit}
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
