import { createClient } from "@supabase/supabase-js";
import { z } from "@/lib/zod";
import { getSupabasePublicEnv } from "@/lib/env";
import type { Database } from "@/types/database";

const serviceRoleEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(20),
});

export function isSupabaseServiceRoleConfigured(): boolean {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key || key.includes("your-service-role-key")) {
    return false;
  }
  return serviceRoleEnvSchema.safeParse({ SUPABASE_SERVICE_ROLE_KEY: key }).success;
}

/**
 * Server-only privileged Supabase client strictly reserved for secured maintenance/cron jobs
 * (e.g. `/api/cron/reseed-demo`). Never import or invoke for standard user mutations.
 */
export function createAdminSupabaseClient() {
  const { url } = getSupabasePublicEnv();
  const parsed = serviceRoleEnvSchema.safeParse({
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  });

  if (!parsed.success) {
    throw new Error(
      "Missing or invalid SUPABASE_SERVICE_ROLE_KEY environment variable for server maintenance operations.",
    );
  }

  return createClient<Database>(url, parsed.data.SUPABASE_SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
