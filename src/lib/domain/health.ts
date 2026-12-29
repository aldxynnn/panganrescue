import packageInfo from "../../../package.json";
import { z } from "@/lib/zod";
import { DEFAULT_GEMINI_MODEL } from "@/lib/domain/ai-food-analysis";
import { POD_GEOFENCE_RADIUS_METERS } from "@/lib/domain/pod-geofence";
import { isSupabaseConfigured } from "@/lib/env";
import { isSupabaseServiceRoleConfigured } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getDemoNearbySurplusListings } from "@/services/matching";
import type { SystemHealthTelemetry } from "@/types/database";

export const healthResponseSchema = z.object({
  status: z.enum(["healthy", "degraded"]),
  service: z.literal("panganrescue"),
  version: z.string().min(1),
  checkedAt: z.string().datetime(),
  database: z.object({
    status: z.enum(["connected", "demo_mode", "degraded"]),
    connected: z.boolean(),
    source: z.enum(["supabase", "demo"]),
    postgisReady: z.boolean(),
    postgisLatencyMs: z.number().nonnegative().nullable(),
    activeListingsCount: z.number().int().nonnegative(),
    activeUrgentCount: z.number().int().nonnegative(),
    totalVerifiedRescues: z.number().int().nonnegative(),
  }),
  features: z.object({
    cronReseed: z.object({
      enabled: z.boolean(),
      mode: z.enum(["configured", "standby"]),
    }),
    aiVision: z.object({
      mode: z.enum(["gemini_live", "heuristic_fallback"]),
      model: z.string().min(1),
    }),
    geofencePod: z.object({
      enabled: z.boolean(),
      maxRadiusMeters: z.number().positive(),
      authoritativePostgis: z.boolean(),
    }),
    auditLog: z.object({
      enabled: z.boolean(),
      rlsStrictAdminOnly: z.boolean(),
    }),
  }),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export interface PostgisProbeOutcome {
  ok: boolean;
  latencyMs: number;
  postgisReady: boolean;
  activeListingsCount: number;
  activeUrgentCount: number;
  totalVerifiedRescues: number;
}

export interface HealthDependencies {
  isConfigured?: () => boolean;
  isServiceRoleConfigured?: () => boolean;
  cronSecret?: string;
  demoReseedEnabled?: boolean;
  geminiApiKey?: string;
  geminiModel?: string;
  probePostgis?: () => Promise<PostgisProbeOutcome>;
  now?: () => Date;
}

const telemetryRpcSchema = z.object({
  postgis_ready: z.boolean(),
  active_listings_count: z.number().int().nonnegative(),
  active_urgent_count: z.number().int().nonnegative(),
  nearby_corridor_count: z.number().int().nonnegative().optional(),
  total_verified_rescues: z.number().int().nonnegative(),
  checked_at: z.string().optional(),
});

function roundMs(ms: number): number {
  return Math.max(0, Math.round(ms * 100) / 100);
}

async function defaultProbePostgis(): Promise<PostgisProbeOutcome> {
  const startedAt = performance.now();
  const supabase = await createServerSupabaseClient();

  const { data, error } = await supabase.rpc("get_system_health_telemetry");
  const elapsedMs = roundMs(performance.now() - startedAt);

  if (!error && data) {
    const parsed = telemetryRpcSchema.safeParse(data as SystemHealthTelemetry);
    if (parsed.success) {
      return {
        ok: true,
        latencyMs: elapsedMs,
        postgisReady: parsed.data.postgis_ready,
        activeListingsCount: parsed.data.active_listings_count,
        activeUrgentCount: parsed.data.active_urgent_count,
        totalVerifiedRescues: parsed.data.total_verified_rescues,
      };
    }
  }

  // Graceful fallback to existing PostGIS radius RPC if telemetry RPC is pending deployment
  const fallbackStart = performance.now();
  const nearby = await supabase.rpc("find_nearby_surplus_listings", {
    p_lat: -6.2088,
    p_lng: 106.8456,
    p_radius_km: 150,
  });
  const fallbackMs = roundMs(performance.now() - fallbackStart);

  if (nearby.error) {
    return {
      ok: false,
      latencyMs: fallbackMs,
      postgisReady: false,
      activeListingsCount: 0,
      activeUrgentCount: 0,
      totalVerifiedRescues: 0,
    };
  }

  const rows = nearby.data ?? [];
  const nowMs = Date.now();
  const urgentThresholdMs = nowMs + 2 * 60 * 60 * 1000;
  const activeUrgentCount = rows.filter((row) => {
    const safeMs = Date.parse(row.safe_until);
    return Number.isFinite(safeMs) && safeMs > nowMs && safeMs <= urgentThresholdMs;
  }).length;

  return {
    ok: true,
    latencyMs: fallbackMs,
    postgisReady: true,
    activeListingsCount: rows.length,
    activeUrgentCount,
    totalVerifiedRescues: 0,
  };
}

/**
 * Measures real database connectivity, PostGIS spatial query latency, active surplus counts,
 * and runtime security/feature capability flags with strictly zero PII or secrets.
 */
export async function collectSystemHealth(deps: HealthDependencies = {}): Promise<HealthResponse> {
  const checkConfigured = deps.isConfigured ?? isSupabaseConfigured;
  const checkServiceRole = deps.isServiceRoleConfigured ?? isSupabaseServiceRoleConfigured;
  const cronSecret = "cronSecret" in deps ? deps.cronSecret : process.env.CRON_SECRET;
  const geminiApiKey = "geminiApiKey" in deps ? deps.geminiApiKey : process.env.GEMINI_API_KEY;
  const geminiModel =
    ("geminiModel" in deps ? deps.geminiModel : process.env.GEMINI_MODEL)?.trim() ||
    DEFAULT_GEMINI_MODEL;
  const now = (deps.now ?? (() => new Date()))();

  const cronEnabled =
    (deps.demoReseedEnabled ?? process.env.PANGANRESCUE_ENABLE_DEMO_RESEED === "true") &&
    Boolean(cronSecret?.trim()) &&
    checkServiceRole();
  const aiLive = Boolean(geminiApiKey?.trim());

  const features: HealthResponse["features"] = {
    cronReseed: {
      enabled: cronEnabled,
      mode: cronEnabled ? "configured" : "standby",
    },
    aiVision: {
      mode: aiLive ? "gemini_live" : "heuristic_fallback",
      model: aiLive ? geminiModel : "heuristic-v1",
    },
    geofencePod: {
      enabled: true,
      maxRadiusMeters: POD_GEOFENCE_RADIUS_METERS,
      authoritativePostgis: true,
    },
    auditLog: {
      enabled: true,
      rlsStrictAdminOnly: true,
    },
  };

  if (!checkConfigured()) {
    const demoStarted = performance.now();
    const demoListings = getDemoNearbySurplusListings({
      lat: -6.2088,
      lng: 106.8456,
      radiusKm: 250,
    });
    const demoLatencyMs = roundMs(performance.now() - demoStarted);
    const activeUrgentCount = demoListings.filter(
      (item) => item.visual_urgency === "critical" || item.visual_urgency === "urgent",
    ).length;

    return {
      status: "healthy",
      service: "panganrescue",
      version: packageInfo.version,
      checkedAt: now.toISOString(),
      database: {
        status: "demo_mode",
        connected: false,
        source: "demo",
        postgisReady: false,
        postgisLatencyMs: demoLatencyMs,
        activeListingsCount: demoListings.length,
        activeUrgentCount,
        totalVerifiedRescues: 3,
      },
      features,
    };
  }

  try {
    const probe = await (deps.probePostgis ?? defaultProbePostgis)();
    if (!probe.ok) {
      return {
        status: "degraded",
        service: "panganrescue",
        version: packageInfo.version,
        checkedAt: now.toISOString(),
        database: {
          status: "degraded",
          connected: false,
          source: "supabase",
          postgisReady: false,
          postgisLatencyMs: probe.latencyMs,
          activeListingsCount: 0,
          activeUrgentCount: 0,
          totalVerifiedRescues: 0,
        },
        features,
      };
    }

    return {
      status: "healthy",
      service: "panganrescue",
      version: packageInfo.version,
      checkedAt: now.toISOString(),
      database: {
        status: "connected",
        connected: true,
        source: "supabase",
        postgisReady: probe.postgisReady,
        postgisLatencyMs: probe.latencyMs,
        activeListingsCount: probe.activeListingsCount,
        activeUrgentCount: probe.activeUrgentCount,
        totalVerifiedRescues: probe.totalVerifiedRescues,
      },
      features,
    };
  } catch {
    return {
      status: "degraded",
      service: "panganrescue",
      version: packageInfo.version,
      checkedAt: now.toISOString(),
      database: {
        status: "degraded",
        connected: false,
        source: "supabase",
        postgisReady: false,
        postgisLatencyMs: null,
        activeListingsCount: 0,
        activeUrgentCount: 0,
        totalVerifiedRescues: 0,
      },
      features,
    };
  }
}
