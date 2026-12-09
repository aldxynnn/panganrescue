import { NextResponse } from "next/server";
import { collectSystemHealth } from "@/lib/domain/health";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const HEALTH_RATE_LIMIT = {
  limit: 60,
  windowMs: 60_000,
} as const;

export async function GET(request: Request): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(`health:ip:${clientIp}`, HEALTH_RATE_LIMIT);

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/health",
      event: "rate_limit_exceeded",
      metadata: { retryAfterSec: rateLimit.retryAfterSec },
    });
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many health telemetry requests. Please wait before retrying.",
        },
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSec) },
      },
    );
  }

  const startedAt = performance.now();

  try {
    const health = await collectSystemHealth();
    const status = health.status === "healthy" ? 200 : 503;

    logger.info({
      route: "/api/health",
      event: "health_check_completed",
      durationMs: performance.now() - startedAt,
      metadata: {
        status: health.status,
        dbStatus: health.database.status,
        postgisLatencyMs: health.database.postgisLatencyMs,
        activeListingsCount: health.database.activeListingsCount,
      },
    });

    return NextResponse.json(health, {
      status,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    logger.error({
      route: "/api/health",
      event: "health_check_error",
      durationMs: performance.now() - startedAt,
      error,
    });
    return NextResponse.json(
      {
        error: {
          code: "HEALTH_CHECK_FAILED",
          message: "Unable to evaluate service health telemetry.",
        },
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      },
    );
  }
}
