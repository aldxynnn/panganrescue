import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { isSupabaseConfigured } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createListingSchema, listingsQuerySchema } from "@/lib/validators/listing";
import { createSurplusListing, listSurplusListings, ServiceError } from "@/services/listings";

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
  const { searchParams } = new URL(request.url);
  const rawQuery: Record<string, string> = {};
  searchParams.forEach((value, key) => {
    rawQuery[key] = value;
  });

  const parsedQuery = listingsQuerySchema.safeParse(rawQuery);
  if (!parsedQuery.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid listing query parameters.",
      parsedQuery.error.flatten().fieldErrors,
    );
  }

  try {
    if (parsedQuery.data.mine === "true") {
      const auth = await requireApiRole(["donor", "admin"]);
      if (!auth.ok) {
        return auth.response;
      }

      const listings = await listSurplusListings(auth.supabase, parsedQuery.data, {
        donorId:
          auth.profile.role === "admin" && parsedQuery.data.scope === "all"
            ? undefined
            : auth.user.id,
      });
      return NextResponse.json({ listings });
    }

    if (!isSupabaseConfigured()) {
      return apiError(
        503,
        "SUPABASE_NOT_CONFIGURED",
        "Supabase environment variables are not configured.",
      );
    }

    const supabase = await createServerSupabaseClient();
    const listings = await listSurplusListings(supabase, parsedQuery.data);
    return NextResponse.json({ listings });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/listings",
      event: "listings_fetch_error",
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to fetch surplus listings.");
  }
}

export async function POST(request: Request) {
  const auth = await requireApiRole(["donor", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return apiError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }

  const parsed = createListingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid surplus listing payload.",
      parsed.error.flatten().fieldErrors,
    );
  }

  try {
    const listing = await createSurplusListing(auth.supabase, auth.user.id, parsed.data);
    return NextResponse.json({ listing }, { status: 201 });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/listings",
      event: "listing_create_error",
      metadata: { actorId: auth.user.id },
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to create surplus listing.");
  }
}
