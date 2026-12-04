import { NextResponse } from "next/server";
import { fetchPublicImpactSummary } from "@/services/impact";

export async function GET() {
  const result = await fetchPublicImpactSummary();

  return NextResponse.json(
    {
      summary: result.summary,
      source: result.source,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60",
      },
    },
  );
}
