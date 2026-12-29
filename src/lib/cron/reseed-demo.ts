import { NextResponse } from "next/server";
import { z } from "@/lib/zod";
import { verifyCronAuthorization } from "@/lib/auth/cron-guard";
import { isSupabaseConfigured } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { checkRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { createAdminSupabaseClient, isSupabaseServiceRoleConfigured } from "@/lib/supabase/admin";
import type { ReseedDemoSummary } from "@/types/database";

const CRON_RATE_LIMIT = {
  limit: 15,
  windowMs: 60_000,
} as const;

const reseedSummarySchema = z.object({
  ok: z.boolean(),
  skipped_reason: z.string().optional(),
  cleaned_junk_listings: z.number().int().nonnegative(),
  cleaned_junk_claims: z.number().int().nonnegative(),
  cleaned_junk_impact_events: z.number().int().nonnegative(),
  expired_stale_listings: z.number().int().nonnegative(),
  reseeded_listings: z.number().int().nonnegative(),
  active_listings_count: z.number().int().nonnegative(),
  active_urgent_count: z.number().int().nonnegative(),
  executed_at: z.string(),
});

export interface ReseedCronDependencies {
  cronSecret?: string;
  demoReseedEnabled?: boolean;
  isConfigured?: () => boolean;
  isServiceRoleConfigured?: () => boolean;
  executeReseedRpc?: () => Promise<{
    data: ReseedDemoSummary | null;
    error: { message: string } | null;
  }>;
}

export async function handleReseedDemoCron(
  request: Request,
  deps: ReseedCronDependencies = {},
): Promise<NextResponse> {
  const clientIp = extractClientIp(request);
  const rateLimit = checkRateLimit(`cron-reseed:ip:${clientIp}`, CRON_RATE_LIMIT);
  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/cron/reseed-demo",
      event: "rate_limit_exceeded",
      metadata: { retryAfterSec: rateLimit.retryAfterSec },
    });
    return NextResponse.json(
      {
        error: {
          code: "RATE_LIMITED",
          message: "Too many cron requests. Please wait before retrying.",
        },
      },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSec) },
      },
    );
  }

  const authHeader = request.headers.get("authorization");
  const secret = "cronSecret" in deps ? deps.cronSecret : process.env.CRON_SECRET;

  if (!verifyCronAuthorization(authHeader, secret)) {
    logger.warn({
      route: "/api/cron/reseed-demo",
      event: "cron_auth_rejected",
    });
    return NextResponse.json(
      {
        error: {
          code: "UNAUTHORIZED",
          message: "Valid Bearer CRON_SECRET authorization is required.",
        },
      },
      { status: 401 },
    );
  }

  // A scheduled request must never rewrite real listings by default.
  const enabled = deps.demoReseedEnabled ?? process.env.PANGANRESCUE_ENABLE_DEMO_RESEED === "true";
  if (!enabled) {
    return NextResponse.json({ status: "skipped", reason: "demo_reseed_disabled" });
  }

  const checkConfigured = deps.isConfigured ?? isSupabaseConfigured;
  const checkServiceRole = deps.isServiceRoleConfigured ?? isSupabaseServiceRoleConfigured;

  if (!checkConfigured() || !checkServiceRole()) {
    return NextResponse.json(
      {
        error: {
          code: "SERVICE_UNAVAILABLE",
          message:
            "Supabase URL and SUPABASE_SERVICE_ROLE_KEY must be configured to run demo reseed.",
        },
      },
      { status: 503 },
    );
  }

  try {
    const runRpc =
      deps.executeReseedRpc ??
      (async () => {
        const adminClient = createAdminSupabaseClient();
        const result = await adminClient.rpc("reseed_demo_corridor_listings");
        return {
          data: (result.data as ReseedDemoSummary | null) ?? null,
          error: result.error ? { message: result.error.message } : null,
        };
      });

    const { data, error } = await runRpc();

    if (error || !data) {
      logger.error({
        route: "/api/cron/reseed-demo",
        event: "reseed_rpc_failed",
        error: error?.message ?? "Empty response",
      });
      return NextResponse.json(
        {
          error: {
            code: "RESEED_RPC_FAILED",
            message: "Demo corridor reseed RPC failed to execute cleanly.",
          },
        },
        { status: 500 },
      );
    }

    const parsed = reseedSummarySchema.safeParse(data);
    if (!parsed.success) {
      logger.error({
        route: "/api/cron/reseed-demo",
        event: "reseed_invalid_payload",
      });
      return NextResponse.json(
        {
          error: {
            code: "INVALID_RPC_PAYLOAD",
            message: "Unexpected response payload from reseed_demo_corridor_listings().",
          },
        },
        { status: 500 },
      );
    }

    logger.info({
      route: "/api/cron/reseed-demo",
      event: "reseed_completed",
      metadata: {
        reseededListings: parsed.data.reseeded_listings,
        activeListings: parsed.data.active_listings_count,
        activeUrgent: parsed.data.active_urgent_count,
      },
    });

    return NextResponse.json(
      {
        status: "ok",
        summary: parsed.data,
      },
      { status: 200 },
    );
  } catch (err) {
    logger.error({
      route: "/api/cron/reseed-demo",
      event: "reseed_unhandled_error",
      error: err,
    });
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: "Failed to execute demo reseed cron.",
        },
      },
      { status: 500 },
    );
  }
}
