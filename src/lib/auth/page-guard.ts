import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ProfileRow, UserRole } from "@/types/database";

export interface AuthenticatedPageContext {
  user: User;
  profile: ProfileRow | null;
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>;
}

export async function requirePageUser(redirectTo = "/login"): Promise<AuthenticatedPageContext> {
  if (!isSupabaseConfigured()) {
    redirect(`${redirectTo}?setup=required`);
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    redirect(redirectTo);
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return {
    user,
    profile: profile ?? null,
    supabase,
  };
}

export async function requirePageRole(
  allowedRoles: readonly UserRole[],
  redirectTo = "/login",
): Promise<AuthenticatedPageContext & { profile: ProfileRow }> {
  const ctx = await requirePageUser(redirectTo);

  if (!ctx.profile || !allowedRoles.includes(ctx.profile.role)) {
    redirect("/dashboard?error=forbidden");
  }

  return {
    ...ctx,
    profile: ctx.profile,
  };
}
