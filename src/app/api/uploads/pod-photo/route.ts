import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { logger } from "@/lib/observability/logger";
import { checkCompositeRateLimit, extractClientIp } from "@/lib/security/rate-limit";
import { ServiceError } from "@/services/listings";
import { uploadListingImage } from "@/services/storage";

export const dynamic = "force-dynamic";

const POD_UPLOAD_RATE_LIMIT = {
  limit: 20,
  windowMs: 60_000,
} as const;

function apiError(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    { status, ...(extraHeaders ? { headers: extraHeaders } : {}) },
  );
}

/**
 * Authenticated POD (Proof of Delivery) photo upload endpoint for couriers, recipients, and admins.
 * Reuses strict MIME + size (<= 5 MB) + magic-byte signature validation and UUID folder scoping.
 */
export async function POST(request: Request) {
  const auth = await requireApiRole(["courier", "recipient", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkCompositeRateLimit(
    [`pod-upload:user:${auth.user.id}`, `pod-upload:ip:${clientIp}`],
    POD_UPLOAD_RATE_LIMIT,
  );

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/uploads/pod-photo",
      event: "rate_limit_exceeded",
      metadata: { actorId: auth.user.id, retryAfterSec: rateLimit.retryAfterSec },
    });
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many proof-of-delivery uploads. Please wait before retrying.",
      { "Retry-After": String(rateLimit.retryAfterSec) },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, "INVALID_FORM_DATA", "Request must be multipart/form-data.");
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return apiError(400, "MISSING_FILE", "An image file field named 'file' is required.");
  }

  try {
    const uploaded = await uploadListingImage(auth.supabase, auth.user.id, fileEntry);
    return NextResponse.json({ image: uploaded }, { status: 201 });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/uploads/pod-photo",
      event: "pod_upload_error",
      metadata: { actorId: auth.user.id },
      error,
    });
    return apiError(500, "UPLOAD_FAILED", "Unable to upload proof-of-delivery photo.");
  }
}
