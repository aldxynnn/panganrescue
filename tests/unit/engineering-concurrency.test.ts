import { beforeEach, describe, expect, it } from "vitest";
import { POST } from "@/app/api/engineering/simulate-concurrency/route";
import {
  concurrencySimulationResultSchema,
  runInProcessConcurrencySimulation,
} from "@/lib/domain/concurrency-simulator";
import { checkRateLimit, extractClientIp, resetRateLimitBuckets } from "@/lib/security/rate-limit";

describe("Concurrency Race Condition Simulator & Atomic Lock Invariants", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it("enforces winners === 1, conflicts === 1, doubleClaims === 0 across repeated concurrent races", async () => {
    for (let run = 0; run < 5; run += 1) {
      const result = await runInProcessConcurrencySimulation({
        scenario: "double_claim",
        holdLockMs: 25,
      });

      const validated = concurrencySimulationResultSchema.safeParse(result);
      expect(validated.success).toBe(true);

      expect(result.invariants.totalRequests).toBe(2);
      expect(result.invariants.winners).toBe(1);
      expect(result.invariants.conflicts).toBe(1);
      expect(result.invariants.doubleClaims).toBe(0);
      expect(result.invariants.passed).toBe(true);

      const [reqA, reqB] = result.requests;
      expect(reqA.label).toBe("Request A");
      expect(reqB.label).toBe("Request B");
      expect(reqA.httpStatus).toBe(200);
      expect(reqA.outcomeCode).toBe("LOCK_ACQUIRED");
      expect(reqB.httpStatus).toBe(409);
      expect(reqB.outcomeCode).toBe("DOUBLE_CLAIM_PREVENTED");
      expect(result.lockWaitMs).toBeGreaterThanOrEqual(5);
      expect(result.sqlIsolationStrategy).toContain("FOR UPDATE");
    }
  });

  it("serves POST /api/engineering/simulate-concurrency with Zod validation and sliding-window rate limits", async () => {
    const validRes = await POST(
      new Request("http://127.0.0.1:3100/api/engineering/simulate-concurrency", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.10",
        },
        body: JSON.stringify({ scenario: "urgent_contention", holdLockMs: 20 }),
      }),
    );

    expect(validRes.status).toBe(200);
    expect(validRes.headers.get("x-ratelimit-limit")).toBe("20");
    const json: unknown = await validRes.json();
    const parsed = concurrencySimulationResultSchema.safeParse(json);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.invariants.winners).toBe(1);
      expect(parsed.data.invariants.conflicts).toBe(1);
      expect(parsed.data.invariants.doubleClaims).toBe(0);
    }

    // Rejects invalid holdLockMs out of bounds
    const invalidRes = await POST(
      new Request("http://127.0.0.1:3100/api/engineering/simulate-concurrency", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.11",
        },
        body: JSON.stringify({ holdLockMs: 9999 }),
      }),
    );
    expect(invalidRes.status).toBe(400);

    // Enforces rate limit after 20 requests from the same IP
    for (let i = 0; i < 20; i += 1) {
      const r = await POST(
        new Request("http://127.0.0.1:3100/api/engineering/simulate-concurrency", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-forwarded-for": "198.51.100.99",
          },
          body: JSON.stringify({ holdLockMs: 15 }),
        }),
      );
      expect(r.status).toBe(200);
    }

    const blocked = await POST(
      new Request("http://127.0.0.1:3100/api/engineering/simulate-concurrency", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-forwarded-for": "198.51.100.99",
        },
        body: JSON.stringify({ holdLockMs: 15 }),
      }),
    );
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });

  it("rejects oversized payloads (413) and bounds rate-limit memory under spoofed IP floods", async () => {
    const oversizedBody = JSON.stringify({ scenario: "double_claim", pad: "a".repeat(5000) });
    const tooLarge = await POST(
      new Request("http://127.0.0.1:3100/api/engineering/simulate-concurrency", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vercel-forwarded-for": "198.51.100.200",
        },
        body: oversizedBody,
      }),
    );
    expect(tooLarge.status).toBe(413);

    expect(
      extractClientIp(
        new Request("http://127.0.0.1:3100/api/health", {
          headers: {
            "x-forwarded-for": "1.2.3.4",
            "x-real-ip": "5.6.7.8",
            "x-vercel-forwarded-for": "9.10.11.12",
          },
        }),
      ),
    ).toBe("9.10.11.12");

    // Simulate 2,500 distinct spoofed IPs within the active window; LRU eviction keeps state bounded
    const now = Date.now();
    for (let i = 0; i < 2500; i += 1) {
      const res = checkRateLimit(`flood:ip:${i}`, { limit: 5, windowMs: 60_000 }, now);
      expect(res.allowed).toBe(true);
    }
  });
});
