import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { adminAuditLogsQuerySchema } from "@/lib/domain/audit-log";
import { logger } from "@/lib/observability/logger";
import { checkCompositeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { listAuditLogsForAdmin } from "@/services/admin";
import { ServiceError } from "@/services/listings";

export const dynamic = "force-dynamic";

const ADMIN_AUDIT_RATE_LIMIT = {
  limit: 60,
  windowMs: 60_000,
} as const;

function apiError(
  status: number,
  code: string,
  message: string,
  issues?: Record<string, string[] | undefined>,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(issues ? { issues } : {}),
      },
    },
    { status, ...(extraHeaders ? { headers: extraHeaders } : {}) },
  );
}

export async function GET(request: Request): Promise<NextResponse> {
  const auth = await requireApiRole(["admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkCompositeRateLimit(
    [`admin-audit-logs:user:${auth.user.id}`, `admin-audit-logs:ip:${clientIp}`],
    ADMIN_AUDIT_RATE_LIMIT,
  );

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/admin/audit-logs",
      event: "rate_limit_exceeded",
      metadata: { actorId: auth.user.id, retryAfterSec: rateLimit.retryAfterSec },
    });
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many audit log requests. Please wait before retrying.",
      undefined,
      { "Retry-After": String(rateLimit.retryAfterSec) },
    );
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    if (value.trim().length > 0 && value !== "all") {
      rawQuery[key] = value;
    }
  });

  const parsed = adminAuditLogsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid audit log filter parameters.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const result = await listAuditLogsForAdmin(auth.supabase, parsed.data);
    return NextResponse.json(result, {
      status: 200,
      headers: {
        "Cache-Control": "no-store, max-age=0",
        "X-RateLimit-Limit": String(rateLimit.limit),
        "X-RateLimit-Remaining": String(rateLimit.remaining),
      },
    });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/admin/audit-logs",
      event: "audit_logs_list_error",
      metadata: { actorId: auth.user.id },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to load operations audit log.");
  }
}
