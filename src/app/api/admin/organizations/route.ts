import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { logger } from "@/lib/observability/logger";
import {
  adminOrganizationsQuerySchema,
  toggleOrganizationVerificationSchema,
} from "@/lib/validators/admin";
import { listOrganizationsForAdmin, updateOrganizationVerification } from "@/services/admin";
import { ServiceError } from "@/services/listings";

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

export async function GET(request: Request) {
  const auth = await requireApiRole(["admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    rawQuery[key] = value;
  });

  const parsed = adminOrganizationsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid organization filter parameters.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const organizations = await listOrganizationsForAdmin(auth.supabase, parsed.data);
    return NextResponse.json({ organizations });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/admin/organizations",
      event: "admin_orgs_list_error",
      metadata: { actorId: auth.user.id },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to load organization verification list.");
  }
}

export async function PATCH(request: Request) {
  const auth = await requireApiRole(["admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = toggleOrganizationVerificationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid verification update payload.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const organization = await updateOrganizationVerification(
      auth.supabase,
      parsed.data.profileId,
      parsed.data.verified,
    );
    return NextResponse.json({ organization });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/admin/organizations",
      event: "admin_orgs_verify_error",
      metadata: { actorId: auth.user.id, targetProfileId: parsed.data.profileId },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to update organization verification status.");
  }
}
