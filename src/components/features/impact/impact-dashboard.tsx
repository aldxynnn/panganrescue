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
import { useTheme } from "@/components/providers/theme-provider";
import { useRealtimeListings } from "@/hooks/use-realtime-listings";
import { formatImpactMetric } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Dictionary, Locale } from "@/lib/i18n/types";
import { cn } from "@/lib/utils";
import type { FoodCategory } from "@/lib/validators/listing";
import type { ImpactDataSource } from "@/services/impact";
import type { PublicImpactSummary } from "@/types/database";

const CATEGORY_COLORS_LIGHT = [
  "rgb(15 81 50)",
  "rgb(21 128 61)",
  "rgb(184 59 10)",
  "rgb(217 119 6)",
  "rgb(52 120 92)",
  "rgb(107 114 128)",
] as const;

const CATEGORY_COLORS_DARK = [
  "rgb(69 196 134)",
  "rgb(74 222 128)",
  "rgb(244 128 73)",
  "rgb(251 191 36)",
  "rgb(110 218 164)",
  "rgb(148 163 155)",
] as const;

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
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const categoryColors = isDark ? CATEGORY_COLORS_DARK : CATEGORY_COLORS_LIGHT;
  const chartColors = {
    grid: isDark ? "rgb(45 54 49)" : "rgb(225 229 220)",
    tick: isDark ? "rgb(166 178 170)" : "rgb(72 83 77)",
    stroke: isDark ? "rgb(69 196 134)" : "rgb(15 81 50)",
    fill: isDark ? "rgb(20 46 34)" : "rgb(234 247 240)",
    dotStroke: isDark ? "rgb(23 28 25)" : "rgb(255 255 255)",
  };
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
              variant={source === "supabase" && realtimeStatus === "subscribed" ? "ok" : "default"}
              className="font-mono uppercase tracking-wider"
            >
              <Radio className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              {source === "demo"
                ? dict.impact.demoBadge
                : realtimeStatus === "subscribed"
                  ? dict.impact.realtimeBadge
                  : dict.impact.verifiedBadge}
            </Badge>
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-semibold leading-[1.12] tracking-tight text-ink-primary sm:text-4xl">
            {dict.impact.title}
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-secondary">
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

      {/* Architectural Hairline KPI Ledger Strip (No 4-Card SaaS Template) */}
      <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-lg border border-border bg-surface lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-ink-secondary">
            <span className="text-xs font-medium">{dict.impact.kpiWeight}</span>
            <Scale className="h-4 w-4 shrink-0 text-brand" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
              {formatImpactMetric(summary.totals.total_weight_kg, "weight")}
            </span>
            <span className="font-mono text-xs text-ink-secondary">kg</span>
          </div>
        </div>

        <div className="min-w-0 border-l border-border p-4 sm:p-5 lg:border-l-0">
          <div className="flex items-center justify-between gap-2 text-ink-secondary">
            <span className="text-xs font-medium">{dict.impact.kpiPortions}</span>
            <Utensils
              className="h-4 w-4 shrink-0 text-brand-terracotta"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
              {formatImpactMetric(summary.totals.total_portions, "portions")}
            </span>
            <span className="font-mono text-xs text-ink-secondary">{dict.common.portionsUnit}</span>
          </div>
        </div>

        <div className="min-w-0 p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 text-ink-secondary">
            <span className="text-xs font-medium">{dict.impact.kpiCo2}</span>
            <Leaf
              className="h-4 w-4 shrink-0 text-status-ok"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline gap-1.5">
            <span className="font-mono text-2xl font-bold tracking-tight text-brand tabular-nums sm:text-3xl">
              {formatImpactMetric(summary.totals.total_co2_saved_kg, "co2")}
            </span>
            <span className="font-mono text-xs text-ink-secondary">kg CO2e</span>
          </div>
        </div>

        <div className="min-w-0 border-l border-border p-4 sm:p-5 lg:border-l-0">
          <div className="flex items-center justify-between gap-2 text-ink-secondary">
            <span className="text-xs font-medium">{dict.impact.kpiRescues}</span>
            <PackageCheck
              className="h-4 w-4 shrink-0 text-brand"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary tabular-nums sm:text-3xl">
              {formatImpactMetric(summary.totals.total_rescues, "count")}
            </span>
            <Badge
              variant={summary.totals.active_urgent_count > 0 ? "terracotta" : "ok"}
              className="font-mono uppercase tracking-wider tabular-nums"
            >
              {summary.totals.active_urgent_count} {dict.impact.urgentNowSuffix}
            </Badge>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid w-full min-w-0 gap-4 lg:grid-cols-12">
        {/* 14-Day Rescue Trend AreaChart */}
        <Card className="min-w-0 overflow-hidden lg:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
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
                  "min-h-[36px] rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "weight_kg"
                    ? "bg-brand text-brand-foreground"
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
                  "min-h-[36px] rounded-sm px-2.5 font-mono text-xs font-semibold transition-colors",
                  trendMetric === "portions"
                    ? "bg-brand text-brand-foreground"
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
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={chartColors.grid}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="shortDate"
                      interval={2}
                      minTickGap={28}
                      tick={{ fontSize: 12, fill: chartColors.tick }}
                      axisLine={{ stroke: chartColors.grid }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 12, fill: chartColors.tick }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<TrendTooltip locale={locale} dict={dict} />} />
                    <Area
                      type="monotone"
                      dataKey={trendMetric}
                      stroke={chartColors.stroke}
                      strokeWidth={2}
                      fill={chartColors.fill}
                      fillOpacity={0.9}
                      isAnimationActive={false}
                      activeDot={{
                        r: 5,
                        fill: chartColors.stroke,
                        stroke: chartColors.dotStroke,
                        strokeWidth: 2,
                      }}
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
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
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
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={chartColors.grid}
                        vertical={false}
                      />
                      <XAxis
                        dataKey="shortLabel"
                        tick={{ fontSize: 12, fill: chartColors.tick }}
                        axisLine={{ stroke: chartColors.grid }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 12, fill: chartColors.tick }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip content={<CategoryTooltip dict={dict} />} />
                      <Bar dataKey="weight_kg" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                        {chartCategoryData.map((entry, idx) => (
                          <Cell
                            key={entry.food_category}
                            fill={categoryColors[idx % categoryColors.length]}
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
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-secondary">
              {dict.impact.recentEyebrow}
            </p>
            <CardTitle className="mt-0.5 text-lg">{dict.impact.recentTitle}</CardTitle>
          </div>
          <Badge variant="brand" className="hidden shrink-0 font-mono sm:inline-flex">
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
                          className="font-mono uppercase tracking-wider"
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
                        <span className="font-mono text-xs">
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
                      <Badge variant="ok" className="font-mono tabular-nums">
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
