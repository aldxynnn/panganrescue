import { buildDemoPublicImpactSummary } from "@/lib/domain/demo-data";
import { URGENT_WINDOW_MS } from "@/lib/domain/expiry";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type {
  CategoryImpactBreakdown,
  DailyImpactTrendPoint,
  OrganizationType,
  PublicImpactSummary,
  RecentVerifiedRescue,
} from "@/types/database";

export type ImpactDataSource = "supabase" | "demo";

export interface PublicImpactResult {
  summary: PublicImpactSummary;
  source: ImpactDataSource;
}

const VALID_ORG_TYPES: readonly OrganizationType[] = [
  "hotel",
  "bakery",
  "restaurant",
  "supermarket",
  "orphanage",
  "food_bank",
  "street_outreach",
  "individual",
];

function toFiniteNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function toSafeOrgType(value: unknown): OrganizationType {
  if (typeof value === "string" && VALID_ORG_TYPES.includes(value as OrganizationType)) {
    return value as OrganizationType;
  }
  return "food_bank";
}

function normalizeImpactSummary(raw: unknown): PublicImpactSummary {
  const fallback = buildDemoPublicImpactSummary();
  if (!raw || typeof raw !== "object") {
    return fallback;
  }

  const record = raw as Partial<PublicImpactSummary>;
  const rawTotals = record.totals;
  const totals = {
    total_weight_kg: toFiniteNumber(rawTotals?.total_weight_kg),
    total_portions: Math.floor(toFiniteNumber(rawTotals?.total_portions)),
    total_co2_saved_kg: toFiniteNumber(rawTotals?.total_co2_saved_kg),
    total_rescues: Math.floor(toFiniteNumber(rawTotals?.total_rescues)),
    active_urgent_count: Math.floor(toFiniteNumber(rawTotals?.active_urgent_count)),
  };

  const daily_trend: DailyImpactTrendPoint[] = Array.isArray(record.daily_trend)
    ? record.daily_trend.map((item) => ({
        date: typeof item.date === "string" ? item.date : "",
        weight_kg: toFiniteNumber(item.weight_kg),
        portions: Math.floor(toFiniteNumber(item.portions)),
        co2_saved_kg: toFiniteNumber(item.co2_saved_kg),
        rescues: Math.floor(toFiniteNumber(item.rescues)),
      }))
    : [];

  const category_breakdown: CategoryImpactBreakdown[] = Array.isArray(record.category_breakdown)
    ? record.category_breakdown.map((item) => ({
        food_category:
          typeof item.food_category === "string" && item.food_category.length > 0
            ? item.food_category
            : "prepared_meal",
        weight_kg: toFiniteNumber(item.weight_kg),
        portions: Math.floor(toFiniteNumber(item.portions)),
        co2_saved_kg: toFiniteNumber(item.co2_saved_kg),
        rescues: Math.floor(toFiniteNumber(item.rescues)),
      }))
    : [];

  const recent_rescues: RecentVerifiedRescue[] = Array.isArray(record.recent_rescues)
    ? record.recent_rescues.map((item) => ({
        id: typeof item.id === "string" ? item.id : "",
        organization_name:
          typeof item.organization_name === "string" && item.organization_name.length > 0
            ? item.organization_name
            : "Verified Community Partner",
        organization_type: toSafeOrgType(item.organization_type),
        area: typeof item.area === "string" && item.area.length > 0 ? item.area : "Indonesia",
        food_category:
          typeof item.food_category === "string" && item.food_category.length > 0
            ? item.food_category
            : "prepared_meal",
        portions: Math.floor(toFiniteNumber(item.portions)),
        weight_kg: toFiniteNumber(item.weight_kg),
        co2_saved_kg: toFiniteNumber(item.co2_saved_kg),
        delivered_at:
          typeof item.delivered_at === "string" ? item.delivered_at : new Date().toISOString(),
      }))
    : [];

  return {
    totals,
    daily_trend,
    category_breakdown,
    recent_rescues,
  };
}

/**
 * Fetches live aggregated public impact telemetry via `get_public_impact_summary()`.
 * Falls back cleanly to deterministic corridor demo data when Supabase is unconfigured.
 */
export async function fetchPublicImpactSummary(): Promise<PublicImpactResult> {
  if (!isSupabaseConfigured()) {
    return {
      summary: buildDemoPublicImpactSummary(),
      source: "demo",
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const now = new Date();
    const nowIso = now.toISOString();
    const urgentCutoffIso = new Date(now.getTime() + URGENT_WINDOW_MS).toISOString();

    const [{ data, error }, urgentCountResult] = await Promise.all([
      supabase.rpc("get_public_impact_summary", {}),
      supabase
        .from("surplus_listings")
        .select("id", { count: "exact", head: true })
        .in("status", ["available", "urgent"])
        .gt("safe_until", nowIso)
        .lte("safe_until", urgentCutoffIso),
    ]);

    if (error || !data) {
      return {
        summary: buildDemoPublicImpactSummary(),
        source: "demo",
      };
    }

    const summary = normalizeImpactSummary(data);
    if (!urgentCountResult.error && typeof urgentCountResult.count === "number") {
      summary.totals.active_urgent_count = urgentCountResult.count;
    }

    return {
      summary,
      source: "supabase",
    };
  } catch {
    return {
      summary: buildDemoPublicImpactSummary(),
      source: "demo",
    };
  }
}
