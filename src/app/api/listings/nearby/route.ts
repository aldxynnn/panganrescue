import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { logger } from "@/lib/observability/logger";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { nearbyListingsQuerySchema } from "@/lib/validators/matching";
import { ServiceError } from "@/services/listings";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  hasAnyActiveLiveListings,
} from "@/services/matching";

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

  const parsed = nearbyListingsQuerySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return apiError(
      400,
      "VALIDATION_ERROR",
      "Invalid geospatial search parameters.",
      parsed.error.flatten().fieldErrors,
    );
  }

  if (!isSupabaseConfigured()) {
    const listings = getDemoNearbySurplusListings(parsed.data);
    return NextResponse.json({
      listings,
      source: "demo",
      center: { lat: parsed.data.lat, lng: parsed.data.lng },
      radiusKm: parsed.data.radiusKm,
    });
  }

  const strictLive = searchParams.get("strictLive") === "true";

  try {
    const supabase = await createServerSupabaseClient();
    const listings = await findNearbySurplusListings(supabase, parsed.data);

    if (listings.length === 0 && !strictLive) {
      const hasActiveLive = await hasAnyActiveLiveListings(supabase);
      if (!hasActiveLive) {
        return NextResponse.json({
          listings: getDemoNearbySurplusListings(parsed.data),
          source: "demo",
          center: { lat: parsed.data.lat, lng: parsed.data.lng },
          radiusKm: parsed.data.radiusKm,
        });
      }
    }

    return NextResponse.json({
      listings,
      source: "supabase",
      center: { lat: parsed.data.lat, lng: parsed.data.lng },
      radiusKm: parsed.data.radiusKm,
    });
  } catch (error) {
    if (error instanceof ServiceError) {
      return apiError(error.status, error.code, error.message);
    }
    logger.error({
      route: "/api/listings/nearby",
      event: "nearby_search_error",
      error,
    });
    return apiError(500, "INTERNAL_ERROR", "Unable to execute geospatial rescue search.");
  }
}
