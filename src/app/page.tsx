import { LandingContent } from "@/components/features/landing/landing-content";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";
import { DEFAULT_SEARCH_COORDINATES } from "@/lib/domain/matching";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchPublicImpactSummary } from "@/services/impact";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  type NearbySurplusListing,
} from "@/services/matching";

export const dynamic = "force-dynamic";

async function loadLandingData(): Promise<{
  listings: NearbySurplusListing[];
  listingsSource: "supabase" | "demo";
  isAuthenticated: boolean;
  canDonate?: boolean;
}> {
  const wideQuery = {
    lat: DEFAULT_SEARCH_COORDINATES.latitude,
    lng: DEFAULT_SEARCH_COORDINATES.longitude,
    radiusKm: 200,
  };

  if (!isSupabaseConfigured()) {
    return {
      listings: getDemoNearbySurplusListings(wideQuery),
      listingsSource: "demo",
      isAuthenticated: false,
    };
  }

  try {
    const supabase = await createServerSupabaseClient();
    const [{ data: userResult }, liveListings] = await Promise.all([
      supabase.auth.getUser(),
      findNearbySurplusListings(supabase, wideQuery),
    ]);

    const profile = userResult.user
      ? (await supabase.from("profiles").select("role").eq("id", userResult.user.id).maybeSingle())
          .data
      : null;
    const canDonate = profile?.role === "donor" || profile?.role === "admin";
    if (liveListings.length === 0) {
      return {
        listings: getDemoNearbySurplusListings(wideQuery),
        listingsSource: "demo",
        isAuthenticated: Boolean(userResult.user),
        canDonate,
      };
    }

    return {
      listings: liveListings,
      listingsSource: "supabase",
      isAuthenticated: Boolean(userResult.user),
      canDonate,
    };
  } catch {
    return {
      listings: getDemoNearbySurplusListings(wideQuery),
      listingsSource: "demo",
      isAuthenticated: false,
    };
  }
}

export default async function HomePage() {
  const nowIso = new Date().toISOString();
  const [impactResult, landingData] = await Promise.all([
    fetchPublicImpactSummary(),
    loadLandingData(),
  ]);

  const { totals } = impactResult.summary;
  const displayedUrgentCount =
    impactResult.source === "supabase" || landingData.listingsSource === "demo"
      ? totals.active_urgent_count
      : landingData.listings.filter(
          (item) => item.remaining_ms > 0 && item.visual_urgency === "critical",
        ).length;

  return (
    <div className="flex min-h-svh w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/" isAuthenticated={landingData.isAuthenticated} />
      <LandingContent
        canDonate={!!landingData.canDonate}
        authenticated={landingData.isAuthenticated}
        impactDemo={impactResult.source === "demo"}
        totals={totals}
        displayedUrgentCount={displayedUrgentCount}
        listings={landingData.listings}
        listingsSource={landingData.listingsSource}
        initialNowIso={nowIso}
      />
      <PublicFooter />
    </div>
  );
}
