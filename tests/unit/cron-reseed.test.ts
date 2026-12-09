import { describe, expect, it } from "vitest";
import { verifyCronAuthorization } from "@/lib/auth/cron-guard";
import { handleReseedDemoCron } from "@/lib/cron/reseed-demo";

const VALID_SECRET = "panganrescue-super-secret-cron-token-2026";

function makeCronRequest(authHeader?: string): Request {
  const headers = new Headers();
  if (authHeader !== undefined) {
    headers.set("authorization", authHeader);
  }
  return new Request("http://localhost:3000/api/cron/reseed-demo", {
    method: "GET",
    headers,
  });
}

describe("verifyCronAuthorization", () => {
  it("fails closed when CRON_SECRET is missing or whitespace", () => {
    expect(verifyCronAuthorization(`Bearer ${VALID_SECRET}`, undefined)).toBe(false);
    expect(verifyCronAuthorization(`Bearer ${VALID_SECRET}`, "")).toBe(false);
    expect(verifyCronAuthorization(`Bearer ${VALID_SECRET}`, "   ")).toBe(false);
  });

  it("rejects missing, malformed, or mismatched authorization headers", () => {
    expect(verifyCronAuthorization(null, VALID_SECRET)).toBe(false);
    expect(verifyCronAuthorization("", VALID_SECRET)).toBe(false);
    expect(verifyCronAuthorization(`Basic ${VALID_SECRET}`, VALID_SECRET)).toBe(false);
    expect(verifyCronAuthorization("Bearer wrong-secret", VALID_SECRET)).toBe(false);
    expect(verifyCronAuthorization(VALID_SECRET, VALID_SECRET)).toBe(false);
  });

  it("accepts exact Bearer CRON_SECRET match", () => {
    expect(verifyCronAuthorization(`Bearer ${VALID_SECRET}`, VALID_SECRET)).toBe(true);
  });
});

describe("handleReseedDemoCron (/api/cron/reseed-demo)", () => {
  it("returns 401 JSON when CRON_SECRET env is empty", async () => {
    const response = await handleReseedDemoCron(makeCronRequest(`Bearer ${VALID_SECRET}`), {
      cronSecret: "",
    });
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 401 JSON when Bearer token does not match", async () => {
    const response = await handleReseedDemoCron(makeCronRequest("Bearer invalid-token"), {
      cronSecret: VALID_SECRET,
    });
    expect(response.status).toBe(401);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 503 JSON when service-role Supabase config is unavailable", async () => {
    const response = await handleReseedDemoCron(makeCronRequest(`Bearer ${VALID_SECRET}`), {
      cronSecret: VALID_SECRET,
      isConfigured: () => true,
      isServiceRoleConfigured: () => false,
    });
    expect(response.status).toBe(503);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("SERVICE_UNAVAILABLE");
  });

  it("returns 500 JSON when reseed_demo_corridor_listings RPC fails", async () => {
    const response = await handleReseedDemoCron(makeCronRequest(`Bearer ${VALID_SECRET}`), {
      cronSecret: VALID_SECRET,
      isConfigured: () => true,
      isServiceRoleConfigured: () => true,
      executeReseedRpc: async () => ({
        data: null,
        error: { message: "Database timeout" },
      }),
    });
    expect(response.status).toBe(500);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("RESEED_RPC_FAILED");
  });

  it("returns 200 JSON with validated reseed summary on authorized invocation", async () => {
    const response = await handleReseedDemoCron(makeCronRequest(`Bearer ${VALID_SECRET}`), {
      cronSecret: VALID_SECRET,
      isConfigured: () => true,
      isServiceRoleConfigured: () => true,
      executeReseedRpc: async () => ({
        data: {
          ok: true,
          cleaned_junk_listings: 2,
          cleaned_junk_claims: 1,
          cleaned_junk_impact_events: 0,
          expired_stale_listings: 1,
          reseeded_listings: 8,
          active_listings_count: 8,
          active_urgent_count: 2,
          executed_at: "2026-12-09T10:00:00.000Z",
        },
        error: null,
      }),
    });

    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      status: string;
      summary: { active_listings_count: number; cleaned_junk_listings: number };
    };
    expect(body.status).toBe("ok");
    expect(body.summary.active_listings_count).toBeGreaterThanOrEqual(6);
    expect(body.summary.cleaned_junk_listings).toBe(2);
  });
});
