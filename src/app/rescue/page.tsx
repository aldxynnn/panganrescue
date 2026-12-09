import type { Metadata } from "next";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";
import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import { DEFAULT_RADIUS_KM, DEFAULT_SEARCH_COORDINATES } from "@/lib/domain/matching";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  hasAnyActiveLiveListings,
  type NearbySurplusListing,
} from "@/services/matching";
import type { UserRole } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Surplus Rescue Map",
  description:
    "Explore real-time surplus food availability across Jakarta, Tangerang, and Bandung with PostGIS radius matching.",
};

async function loadPublicRescueInitialState(): Promise<{
  userRole: UserRole | null;
  listings: NearbySurplusListing[];
  source: "supabase" | "demo";
  nowIso: string;
}> {
  const now = new Date();
  const nowIso = now.toISOString();
  const defaultQuery = {
    lat: DEFAULT_SEARCH_COORDINATES.latitude,
    lng: DEFAULT_SEARCH_COORDINATES.longitude,
    radiusKm: DEFAULT_RADIUS_KM,
  };

  if (!isSupabaseConfigured()) {
    return {
      userRole: null,
      listings: getDemoNearbySurplusListings(defaultQuery, now),
      source: "demo",
      nowIso,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const [{ data: userResult }, liveListings] = await Promise.all([
      supabase.auth.getUser(),
      findNearbySurplusListings(supabase, defaultQuery),
    ]);

    let userRole: UserRole | null = null;
    if (userResult.user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userResult.user.id)
        .maybeSingle();
      userRole = profile?.role ?? "recipient";
    }

    if (liveListings.length === 0) {
      const hasActiveLive = await hasAnyActiveLiveListings(supabase);
      if (!hasActiveLive) {
        return {
          userRole,
          listings: getDemoNearbySurplusListings(defaultQuery, now),
          source: "demo",
          nowIso,
        };
      }
    }

    return {
      userRole,
      listings: liveListings,
      source: "supabase",
      nowIso,
    };
  } catch {
    return {
      userRole: null,
      listings: getDemoNearbySurplusListings(defaultQuery, now),
      source: "demo",
      nowIso,
    };
  }
}

export default async function PublicRescuePage() {
  const { userRole, listings, source, nowIso } = await loadPublicRescueInitialState();

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/rescue" isAuthenticated={userRole !== null} />
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6">
        <RescueWorkspace
          mode="public"
          userRole={userRole}
          initialListings={listings}
          initialSource={source}
          initialNowIso={nowIso}
        />
      </main>
      <PublicFooter />
    </div>
  );
}
