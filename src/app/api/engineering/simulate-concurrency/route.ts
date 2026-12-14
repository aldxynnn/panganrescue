import { NextResponse } from "next/server";
import {
  runConcurrencySimulation,
  simulateConcurrencyRequestSchema,
} from "@/lib/domain/concurrency-simulator";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const CONCURRENCY_SIM_RATE_LIMIT = {
  limit: 20,
  windowMs: 60_000,
} as const;

const CONCURRENCY_SIM_GLOBAL_RATE_LIMIT = {
  limit: 60,
  windowMs: 60_000,
} as const;

const MAX_REQUEST_BODY_BYTES = 4096;

export async function POST(request: Request): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(
    `engineering-concurrency:ip:${clientIp}`,
    CONCURRENCY_SIM_RATE_LIMIT,
  );
  const globalRateLimit = rateLimit.allowed
    ? checkRateLimit("engineering-concurrency:global", CONCURRENCY_SIM_GLOBAL_RATE_LIMIT)
    : rateLimit;

  if (!rateLimit.allowed || !globalRateLimit.allowed) {
    const activeLimit = !rateLimit.allowed ? rateLimit : globalRateLimit;
    logger.warn({
      route: "/api/engineering/simulate-concurrency",
      event: "rate_limit_exceeded",
      metadata: { retryAfterSec: activeLimit.retryAfterSec },
    });
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many concurrency simulation requests. Please wait before retrying.",
        },
      },
      {
        status: 429,
        headers: { "Retry-After": String(activeLimit.retryAfterSec) },
      },
    );
  }

  let rawBody: unknown = undefined;
  const contentLengthHeader = request.headers.get("content-length");
  const declaredBytes = contentLengthHeader ? Number(contentLengthHeader) : 0;
  if (Number.isFinite(declaredBytes) && declaredBytes > MAX_REQUEST_BODY_BYTES) {
    return NextResponse.json(
      {
        error: {
          code: "PAYLOAD_TOO_LARGE",
          message: "Simulation request payload is too large.",
        },
      },
      { status: 413 },
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json") && contentLengthHeader !== "0") {
    try {
      const text = await request.text();
      if (Buffer.byteLength(text, "utf8") > MAX_REQUEST_BODY_BYTES) {
        return NextResponse.json(
          {
            error: {
              code: "PAYLOAD_TOO_LARGE",
              message: "Simulation request payload is too large.",
            },
          },
          { status: 413 },
        );
      }
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text) as unknown;
      }
    } catch {
      return NextResponse.json(
        {
          error: {
            code: "INVALID_JSON",
            message: "Request body must be valid JSON.",
          },
        },
        { status: 400 },
      );
    }
  }

  const parsed = simulateConcurrencyRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid concurrency simulation parameters.",
          issues: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const startedAt = performance.now();

  try {
    const simulation = await runConcurrencySimulation(parsed.data);

    logger.info({
      route: "/api/engineering/simulate-concurrency",
      event: "concurrency_simulation_completed",
      durationMs: performance.now() - startedAt,
      metadata: {
        runId: simulation.runId,
        executionMode: simulation.executionMode,
        lockWaitMs: simulation.lockWaitMs,
        winners: simulation.invariants.winners,
        conflicts: simulation.invariants.conflicts,
        doubleClaims: simulation.invariants.doubleClaims,
      },
    });

    return NextResponse.json(simulation, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    logger.error({
      route: "/api/engineering/simulate-concurrency",
      event: "concurrency_simulation_failed",
      durationMs: performance.now() - startedAt,
      error,
    });
    return NextResponse.json(
      {
        error: {
          code: "SIMULATION_FAILED",
          message: "Unable to execute concurrency lock simulation.",
        },
      },
      { status: 500 },
    );
  }
}
