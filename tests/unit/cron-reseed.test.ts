import { beforeEach, describe, expect, it } from "vitest";
import { POST as postCron } from "@/app/api/cron/reseed-demo/route";
import { verifyCronAuthorization } from "@/lib/auth/cron-guard";
import { handleReseedDemoCron } from "@/lib/cron/reseed-demo";
import { resetRateLimitBuckets } from "@/lib/security/rate-limit";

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
  beforeEach(() => {
    resetRateLimitBuckets();
  });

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

  it("skips scheduled writes unless the database is explicitly configured for demos", async () => {
    const response = await handleReseedDemoCron(makeCronRequest("Bearer " + VALID_SECRET), {
      cronSecret: VALID_SECRET,
      demoReseedEnabled: false,
      isConfigured: () => true,
      isServiceRoleConfigured: () => true,
      executeReseedRpc: async () => {
        throw new Error("unexpected demo reseed");
      },
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "skipped", reason: "demo_reseed_disabled" });
  });

  it("returns 503 JSON when service-role Supabase config is unavailable", async () => {
    const response = await handleReseedDemoCron(makeCronRequest(`Bearer ${VALID_SECRET}`), {
      cronSecret: VALID_SECRET,
      demoReseedEnabled: true,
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
      demoReseedEnabled: true,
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
      demoReseedEnabled: true,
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

  it("enforces per-IP rate limiting (429) against brute-force spam and fails closed on POST", async () => {
    const postRes = await postCron(
      new Request("http://localhost:3000/api/cron/reseed-demo", {
        method: "POST",
        headers: { "x-forwarded-for": "203.0.113.77", authorization: "Bearer wrong" },
      }),
    );
    expect(postRes.status).toBe(401);

    for (let i = 0; i < 14; i += 1) {
      const r = await handleReseedDemoCron(
        new Request("http://localhost:3000/api/cron/reseed-demo", {
          method: "GET",
          headers: { "x-forwarded-for": "203.0.113.77", authorization: "Bearer wrong" },
        }),
        { cronSecret: VALID_SECRET },
      );
      expect(r.status).toBe(401);
    }

    const blocked = await handleReseedDemoCron(
      new Request("http://localhost:3000/api/cron/reseed-demo", {
        method: "GET",
        headers: { "x-forwarded-for": "203.0.113.77", authorization: "Bearer wrong" },
      }),
      { cronSecret: VALID_SECRET },
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});
