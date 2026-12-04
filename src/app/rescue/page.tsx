import type { Metadata } from "next";
import { PublicHeader } from "@/components/features/layout/public-header";
import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Surplus Rescue Map",
  description:
    "Explore real-time surplus food availability across Jakarta, Tangerang, and Bandung with PostGIS radius matching.",
};

async function getOptionalViewerRole(): Promise<UserRole | null> {
  if (!isSupabaseConfigured()) {
    return null;
  }

  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return null;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    return profile?.role ?? "recipient";
  } catch {
    return null;
  }
}

export default async function PublicRescuePage() {
  const userRole = await getOptionalViewerRole();

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/rescue" isAuthenticated={userRole !== null} />
      <main className="mx-auto w-full min-w-0 max-w-7xl px-4 py-6 sm:px-6">
        <RescueWorkspace mode="public" userRole={userRole} />
      </main>
    </div>
  );
}
