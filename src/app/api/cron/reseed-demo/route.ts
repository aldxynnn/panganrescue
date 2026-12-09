import type { NextResponse } from "next/server";
import { handleReseedDemoCron } from "@/lib/cron/reseed-demo";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  return handleReseedDemoCron(request);
}

export async function POST(request: Request): Promise<NextResponse> {
  return handleReseedDemoCron(request);
}
