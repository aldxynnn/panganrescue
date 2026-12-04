import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import { requirePageUser } from "@/lib/auth/page-guard";
import { DEFAULT_RADIUS_KM, DEFAULT_SEARCH_COORDINATES } from "@/lib/domain/matching";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  type NearbySurplusListing,
} from "@/services/matching";

export const dynamic = "force-dynamic";

export default async function RescueFeedPage() {
  const { profile, supabase } = await requirePageUser("/login");
  const now = new Date();
  const nowIso = now.toISOString();
  const defaultQuery = {
    lat: DEFAULT_SEARCH_COORDINATES.latitude,
    lng: DEFAULT_SEARCH_COORDINATES.longitude,
    radiusKm: DEFAULT_RADIUS_KM,
  };

  let listings: NearbySurplusListing[] = [];
  let source: "supabase" | "demo" = "supabase";

  try {
    listings = await findNearbySurplusListings(supabase, defaultQuery);
  } catch {
    listings = getDemoNearbySurplusListings(defaultQuery, now);
    source = "demo";
  }

  return (
    <RescueWorkspace
      mode="dashboard"
      userRole={profile?.role ?? "recipient"}
      initialListings={listings}
      initialSource={source}
      initialNowIso={nowIso}
    />
  );
}
