import type { User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { ProfileRow, UserRole } from "@/types/database";

export interface ApiAuthClient {
  auth: {
    getUser: () => Promise<{
      data: { user: User | null };
      error: { message: string } | null;
    }>;
  };
  fetchProfile: (userId: string) => Promise<ProfileRow | null>;
}

type ServerSupabaseClient = Awaited<ReturnType<typeof createServerSupabaseClient>>;

export type ApiGuardResult<TClient = ServerSupabaseClient> =
  | {
      ok: true;
      user: User;
      profile: ProfileRow | null;
      supabase: TClient;
    }
  | {
      ok: false;
      response: NextResponse;
    };

export type ApiRoleGuardResult<TClient = ServerSupabaseClient> =
  | {
      ok: true;
      user: User;
      profile: ProfileRow;
      supabase: TClient;
    }
  | {
      ok: false;
      response: NextResponse;
    };

function jsonError(status: 401 | 403 | 503, code: string, message: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    { status },
  );
}

/**
 * Authenticates an API route request and ALWAYS returns a JSON 401/503 response
 * when unauthorized — never calls `redirect()` or throws `NEXT_REDIRECT`.
 */
export async function requireApiUser(): Promise<ApiGuardResult<ServerSupabaseClient>>;
export async function requireApiUser<TClient extends ApiAuthClient>(
  customClient: TClient,
): Promise<ApiGuardResult<TClient>>;
export async function requireApiUser<TClient extends ApiAuthClient>(
  customClient?: TClient,
): Promise<ApiGuardResult<ServerSupabaseClient> | ApiGuardResult<TClient>> {
  if (customClient) {
    const {
      data: { user },
      error,
    } = await customClient.auth.getUser();

    if (error || !user) {
      return {
        ok: false,
        response: jsonError(401, "UNAUTHORIZED", "Authentication required."),
      };
    }

    const profile = await customClient.fetchProfile(user.id);
    return {
      ok: true,
      user,
      profile,
      supabase: customClient,
    };
  }

  if (!isSupabaseConfigured()) {
    return {
      ok: false,
      response: jsonError(
        503,
        "SUPABASE_NOT_CONFIGURED",
        "Supabase environment variables are not configured.",
      ),
    };
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    return {
      ok: false,
      response: jsonError(401, "UNAUTHORIZED", "Authentication required."),
    };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  return {
    ok: true,
    user,
    profile: profile ?? null,
    supabase,
  };
}

/**
 * Authorizes an API route request by profile role and ALWAYS returns JSON 401/403.
 */
export async function requireApiRole(
  allowedRoles: readonly UserRole[],
): Promise<ApiRoleGuardResult<ServerSupabaseClient>>;
export async function requireApiRole<TClient extends ApiAuthClient>(
  allowedRoles: readonly UserRole[],
  customClient: TClient,
): Promise<ApiRoleGuardResult<TClient>>;
export async function requireApiRole<TClient extends ApiAuthClient>(
  allowedRoles: readonly UserRole[],
  customClient?: TClient,
): Promise<ApiRoleGuardResult<ServerSupabaseClient> | ApiRoleGuardResult<TClient>> {
  if (customClient) {
    const authResult = await requireApiUser(customClient);
    if (!authResult.ok) {
      return authResult;
    }
    if (!authResult.profile || !allowedRoles.includes(authResult.profile.role)) {
      return {
        ok: false,
        response: jsonError(
          403,
          "FORBIDDEN",
          "Your account role does not have permission for this action.",
        ),
      };
    }
    return {
      ok: true,
      user: authResult.user,
      profile: authResult.profile,
      supabase: authResult.supabase,
    };
  }

  const authResult = await requireApiUser();
  if (!authResult.ok) {
    return authResult;
  }

  if (!authResult.profile || !allowedRoles.includes(authResult.profile.role)) {
    return {
      ok: false,
      response: jsonError(
        403,
        "FORBIDDEN",
        "Your account role does not have permission for this action.",
      ),
    };
  }

  return {
    ok: true,
    user: authResult.user,
    profile: authResult.profile,
    supabase: authResult.supabase,
  };
}
