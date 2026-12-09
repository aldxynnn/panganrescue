import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { isSupabaseConfigured } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { updateListingSchema, uuidParamSchema } from "@/lib/validators/listing";
import { getSurplusListingById, ServiceError, updateSurplusListing } from "@/services/listings";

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

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  const idParsed = uuidParamSchema.safeParse(id);
  if (!idParsed.success) {
    return apiError(400, "INVALID_ID", "Listing ID must be a valid UUID.");
  }

  if (!isSupabaseConfigured()) {
    return apiError(
      503,
      "SUPABASE_NOT_CONFIGURED",
      "Supabase environment variables are not configured.",
    );
  }

  try {
    const supabase = await createServerSupabaseClient();
    const listing = await getSurplusListingById(supabase, idParsed.data);
    return NextResponse.json({ listing });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/listings/[id]",
      event: "listing_get_error",
      metadata: { listingId: idParsed.data },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to retrieve surplus listing.");
  }
}

export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireApiRole(["donor", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  const { id } = await context.params;
  const idParsed = uuidParamSchema.safeParse(id);
  if (!idParsed.success) {
    return apiError(400, "INVALID_ID", "Listing ID must be a valid UUID.");
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = updateListingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid listing update payload.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const listing = await updateSurplusListing(
      auth.supabase,
      idParsed.data,
      { id: auth.user.id, role: auth.profile.role },
      parsed.data,
    );
    return NextResponse.json({ listing });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/listings/[id]",
      event: "listing_update_error",
      metadata: { actorId: auth.user.id, listingId: idParsed.data },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to update surplus listing.");
  }
}
