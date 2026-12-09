import { NextResponse } from "next/server";
import { requireApiRole, requireApiUser } from "@/lib/auth/api-guard";
import { logger } from "@/lib/observability/logger";
import { claimsQuerySchema } from "@/lib/validators/claim";
import { claimListingSchema } from "@/lib/validators/listing";
import { createClaim, listClaims } from "@/services/claims";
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
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  if (!auth.profile) {
    return apiError(403, "FORBIDDEN", "User profile is required to access claims.");
  }

  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    rawQuery[key] = value;
  });

  const parsedQuery = claimsQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid claims query parameters.",
      parsedQuery.error.flatten().fieldErrors,
    );
  }

  try {
    const claims = await listClaims(
      auth.supabase,
      { id: auth.user.id, role: auth.profile.role },
      parsedQuery.data,
    );
    return NextResponse.json({ claims });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/claims",
      event: "claims_list_error",
      metadata: { actorId: auth.user.id },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch claims.");
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["recipient", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = claimListingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid claim request payload.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const claim = await createClaim(auth.supabase, parsed.data);
    return NextResponse.json({ claim }, { status: 201 });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/claims",
      event: "claim_create_error",
      metadata: { actorId: auth.user.id, listingId: parsed.data.listingId },
      error,
    });
    return apiError(500, "CLAIM_FAILED", "Unable to claim surplus listing.");
  }
}
