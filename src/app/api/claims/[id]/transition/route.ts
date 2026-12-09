import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api-guard";
import { logger } from "@/lib/observability/logger";
import { claimTransitionSchema } from "@/lib/validators/claim";
import { uuidParamSchema } from "@/lib/validators/listing";
import { transitionClaim } from "@/services/claims";
import { ServiceError } from "@/services/listings";
import type { UserRole } from "@/types/database";

function apiError(
  status: number,
  code: string,
  message: string,
  issues?: Record<string, string[] | undefined>,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(issues ? { issues } : {}),
      },
    },
    { status },
  );
}

const ACTION_ALLOWED_ROLES: Readonly<Record<string, readonly UserRole[]>> = {
  assign_courier: ["courier", "admin"],
  pickup: ["courier", "admin"],
  deliver: ["courier", "recipient", "admin"],
  cancel: ["donor", "recipient", "courier", "admin"],
};

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.profile) {
    return apiError(403, "FORBIDDEN", "A verified profile is required for claim transitions.");
  }

  const { id } = await context.params;
  const idParsed = uuidParamSchema.safeParse(id);
  if (!idParsed.success) {
    return apiError(400, "INVALID_ID", "Claim ID must be a valid UUID.");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = claimTransitionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid claim transition payload.",
      parsed.error.flatten().fieldErrors,
    );
  }

  const allowedRoles = ACTION_ALLOWED_ROLES[parsed.data.action] ?? [];
  if (!allowedRoles.includes(auth.profile.role)) {
    return apiError(
      403,
      "FORBIDDEN",
      "Your account role does not have permission for this transition.",
    );
  }

  try {
    const claim = await transitionClaim(auth.supabase, idParsed.data, parsed.data);
    return NextResponse.json({ claim });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/claims/[id]/transition",
      event: "claim_transition_error",
      metadata: { actorId: auth.user.id, claimId: idParsed.data, action: parsed.data.action },
      error,
    });
    return apiError(500, "TRANSITION_FAILED", "Unable to transition claim status.");
  }
}
