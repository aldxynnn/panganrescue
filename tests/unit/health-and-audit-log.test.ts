import packageInfo from "../../package.json";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getHealth } from "@/app/api/health/route";
import {
  adminAuditLogsQuerySchema,
  extractAuditEntityRef,
  filterAuditLogs,
  formatAuditMetadataSummary,
  paginateAuditLogs,
} from "@/lib/domain/audit-log";
import { collectSystemHealth, healthResponseSchema } from "@/lib/domain/health";
import { resetRateLimitBuckets } from "@/lib/security/rate-limit";
import type { AuditLogRow } from "@/types/database";

const SAMPLE_AUDIT_LOGS: AuditLogRow[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    created_at: "2026-12-09T11:00:00.000Z",
    actor_id: "11111111-1111-4111-8111-111111111101",
    actor_role: "donor",
    action: "listing.created",
    entity_type: "surplus_listing",
    entity_id: "aaaa1111-1111-4111-8111-111111111101",
    metadata: {
      food_category: "prepared_meal",
      quantity_portions: 85,
      weight_kg: 34,
      status: "urgent",
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    created_at: "2026-12-09T11:10:00.000Z",
    actor_id: "22222222-2222-4222-8222-222222222201",
    actor_role: "courier",
    action: "claim.delivered_pod_verified",
    entity_type: "claim",
    entity_id: "cccc1111-1111-4111-8111-111111111103",
    metadata: {
      handover_code: "PR-A1B2C3",
      listing_id: "aaaa1111-1111-4111-8111-111111111101",
      previous_status: "picked_up",
      new_status: "delivered",
      claimed_portions: 85,
      pod_geofence_verified: true,
      pod_distance_m: 42.6,
    },
  },
  {
    id: "00000000-0000-4000-8000-000000000003",
    created_at: "2026-12-09T11:20:00.000Z",
    actor_id: null,
    actor_role: "system",
    action: "system.demo_reseed",
    entity_type: "corridor_demo",
    entity_id: null,
    metadata: {
      ok: true,
      reseeded_listings: 8,
      active_listings_count: 8,
    },
  },
];

describe("/api/health Contract & Zero-Secret Guarantees", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it("matches strict healthResponseSchema in connected PostGIS mode and never leaks secrets or PII", async () => {
    const secretCron = "super-secret-cron-token-999";
    const secretGemini = "AIzaSyVerySecretGeminiKey1234567890";

    const health = await collectSystemHealth({
      isConfigured: () => true,
      isServiceRoleConfigured: () => true,
      cronSecret: secretCron,
      demoReseedEnabled: true,
      geminiApiKey: secretGemini,
      geminiModel: "gemini-2.5-flash",
      probePostgis: async () => ({
        ok: true,
        latencyMs: 14.35,
        postgisReady: true,
        activeListingsCount: 8,
        activeUrgentCount: 2,
        totalVerifiedRescues: 15,
      }),
    });

    const parsed = healthResponseSchema.safeParse(health);
    expect(parsed.success).toBe(true);
    expect(health.status).toBe("healthy");
    expect(health.version).toBe(packageInfo.version);
    expect(health.database.connected).toBe(true);
    expect(health.database.postgisLatencyMs).toBe(14.35);
    expect(health.database.activeListingsCount).toBe(8);
    expect(health.features.cronReseed.enabled).toBe(true);
    expect(health.features.aiVision.mode).toBe("gemini_live");
    expect(health.features.geofencePod.maxRadiusMeters).toBe(250);

    const serialized = JSON.stringify(health);
    expect(serialized).not.toContain(secretCron);
    expect(serialized).not.toContain(secretGemini);
    expect(serialized).not.toMatch(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/);
  });

  it("reports degraded status cleanly when PostGIS probe fails", async () => {
    const health = await collectSystemHealth({
      isConfigured: () => true,
      isServiceRoleConfigured: () => false,
      cronSecret: "",
      geminiApiKey: "",
      probePostgis: async () => ({
        ok: false,
        latencyMs: 420.5,
        postgisReady: false,
        activeListingsCount: 0,
        activeUrgentCount: 0,
        totalVerifiedRescues: 0,
      }),
    });

    expect(healthResponseSchema.safeParse(health).success).toBe(true);
    expect(health.status).toBe("degraded");
    expect(health.database.status).toBe("degraded");
    expect(health.features.cronReseed.mode).toBe("standby");
    expect(health.features.aiVision.mode).toBe("heuristic_fallback");
  });

  it("GET /api/health returns valid JSON contract with Cache-Control and rate-limit headers", async () => {
    const prevForceDemo = process.env.PANGANRESCUE_FORCE_DEMO;
    process.env.PANGANRESCUE_FORCE_DEMO = "true";
    try {
      const res = await getHealth(
        new Request("http://127.0.0.1:3100/api/health", {
          headers: { "x-forwarded-for": "198.51.100.50" },
        }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toContain("no-store");
      expect(res.headers.get("x-ratelimit-limit")).toBe("60");
      const json: unknown = await res.json();
      expect(healthResponseSchema.safeParse(json).success).toBe(true);
    } finally {
      if (prevForceDemo === undefined) {
        delete process.env.PANGANRESCUE_FORCE_DEMO;
      } else {
        process.env.PANGANRESCUE_FORCE_DEMO = prevForceDemo;
      }
    }
  });
});

describe("Admin Audit Log Filter, Search, Pagination & Metadata Helpers", () => {
  it("validates query parameters via Zod with sensible defaults", () => {
    const defaults = adminAuditLogsQuerySchema.parse({});
    expect(defaults.page).toBe(1);
    expect(defaults.pageSize).toBe(15);

    const valid = adminAuditLogsQuerySchema.safeParse({
      action: "claim.delivered_pod_verified",
      entityType: "claim",
      search: "PR-A1B2C3",
      page: "2",
      pageSize: "25",
    });
    expect(valid.success).toBe(true);

    const invalidAction = adminAuditLogsQuerySchema.safeParse({
      action: "drop.table",
    });
    expect(invalidAction.success).toBe(false);
  });

  it("filters audit logs by action, entity type, handover code, and UUID search", () => {
    expect(filterAuditLogs(SAMPLE_AUDIT_LOGS, { action: "system.demo_reseed" })).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_AUDIT_LOGS, { entityType: "claim" })).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_AUDIT_LOGS, { search: "pr-a1b2c3" })).toHaveLength(1);
    expect(filterAuditLogs(SAMPLE_AUDIT_LOGS, { search: "aaaa1111" })).toHaveLength(2);
    expect(filterAuditLogs(SAMPLE_AUDIT_LOGS, { search: "nonexistent-code" })).toHaveLength(0);
  });

  it("paginates entries cleanly and extracts zero-PII entity refs and metadata badges", () => {
    const page1 = paginateAuditLogs(SAMPLE_AUDIT_LOGS, 1, 2);
    expect(page1.logs).toHaveLength(2);
    expect(page1.pagination).toEqual({
      page: 1,
      pageSize: 2,
      total: 3,
      totalPages: 2,
      hasPrev: false,
      hasNext: true,
    });

    const page2 = paginateAuditLogs(SAMPLE_AUDIT_LOGS, 2, 2);
    expect(page2.logs).toHaveLength(1);
    expect(page2.pagination.hasPrev).toBe(true);
    expect(page2.pagination.hasNext).toBe(false);

    expect(extractAuditEntityRef(SAMPLE_AUDIT_LOGS[1]!)).toBe("PR-A1B2C3");
    expect(extractAuditEntityRef(SAMPLE_AUDIT_LOGS[0]!)).toBe("aaaa1111");
    expect(extractAuditEntityRef(SAMPLE_AUDIT_LOGS[2]!)).toBeNull();

    const podSummary = formatAuditMetadataSummary(SAMPLE_AUDIT_LOGS[1]!);
    expect(podSummary).toContain("picked_up → delivered");
    expect(podSummary).toContain("85p");
    expect(podSummary).toContain("POD OK (43 m)");

    const reseedSummary = formatAuditMetadataSummary(SAMPLE_AUDIT_LOGS[2]!);
    expect(reseedSummary).toContain("reseeded: 8");
    expect(reseedSummary).toContain("active: 8");
  });
});
