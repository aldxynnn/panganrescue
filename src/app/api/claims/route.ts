import { NextResponse } from "next/server";
import { requireApiRole } from "@/lib/auth/api-guard";
import { claimListingSchema } from "@/lib/validators/listing";

export async function POST(request: Request) {
  const auth = await requireApiRole(["recipient", "admin"]);
  if (!auth.ok) {
    return auth.response;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      {
        error: {
          code: "INVALID_JSON",
          message: "Request body must be valid JSON.",
        },
      },
      { status: 400 },
    );
  }

  const parsed = claimListingSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid claim request payload.",
          issues: parsed.error.flatten().fieldErrors,
        },
      },
      { status: 400 },
    );
  }

  const { data, error } = await auth.supabase.rpc("claim_surplus_listing", {
    p_listing_id: parsed.data.listingId,
    p_portions: parsed.data.portions,
  });

  if (error) {
    const status = error.code === "42501" ? 403 : error.code === "P0002" ? 404 : 409;
    return NextResponse.json(
      {
        error: {
          code: error.code ?? "CLAIM_FAILED",
          message: error.message,
        },
      },
      { status },
    );
  }

  return NextResponse.json({ claim: data }, { status: 201 });
}
