import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { sanitizeAuthRedirectPath } from "@/lib/validators/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextPath = sanitizeAuthRedirectPath(searchParams.get("next"));

  if (code && isSupabaseConfigured()) {
    try {
      const supabase = await createServerSupabaseClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(new URL(nextPath, origin));
      }
    } catch {
      // Fall through to error redirect below.
    }
  }

  const fallbackTarget =
    nextPath === "/reset-password" ? "/reset-password?error=expired" : "/login";
  return NextResponse.redirect(new URL(fallbackTarget, origin));
}
