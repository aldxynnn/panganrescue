import { NextResponse } from "next/server";
import { z } from "zod";
import { verifyCronAuthorization } from "@/lib/auth/cron-guard";
import { isSupabaseConfigured } from "@/lib/env";
import { createAdminSupabaseClient, isSupabaseServiceRoleConfigured } from "@/lib/supabase/admin";
import type { ReseedDemoSummary } from "@/types/database";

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
  const authHeader = request.headers.get("authorization");
  const secret = "cronSecret" in deps ? deps.cronSecret : process.env.CRON_SECRET;

  if (!verifyCronAuthorization(authHeader, secret)) {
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
      return NextResponse.json(
        {
          error: {
            code: "RESEED_RPC_FAILED",
            message: error?.message ?? "Demo corridor reseed RPC returned an empty response.",
          },
        },
        { status: 500 },
      );
    }

    const parsed = reseedSummarySchema.safeParse(data);
    if (!parsed.success) {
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

    return NextResponse.json(
      {
        status: "ok",
        summary: parsed.data,
      },
      { status: 200 },
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: {
          code: "INTERNAL_ERROR",
          message: err instanceof Error ? err.message : "Failed to execute demo reseed cron.",
        },
      },
      { status: 500 },
    );
  }
}
