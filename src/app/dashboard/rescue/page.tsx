import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import { requirePageUser } from "@/lib/auth/page-guard";
import { uuidParamSchema } from "@/lib/validators/listing";
import { parseGeographyPoint } from "@/services/listings";
import { DEFAULT_RADIUS_KM, DEFAULT_SEARCH_COORDINATES } from "@/lib/domain/matching";
import {
  findNearbySurplusListings,
  getDemoNearbySurplusListings,
  type NearbySurplusListing,
} from "@/services/matching";

export const dynamic = "force-dynamic";

export default async function RescueFeedPage({
  searchParams,
}: {
  searchParams: Promise<{ listing?: string; city?: string }>;
}) {
  const { profile, supabase } = await requirePageUser("/login");
  const params = await searchParams;
  const selected = uuidParamSchema.safeParse(params.listing);
  // For GPS searches, rebuild the area from the public pickup location, never the user's coordinates.
  const pickup =
    selected.success && params.city === "custom"
      ? parseGeographyPoint(
          (
            await supabase
              .from("surplus_listings")
              .select("location")
              .eq("id", selected.data)
              .in("status", ["available", "urgent"])
              .maybeSingle()
          ).data?.location,
        )
      : null;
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
      initialPickup={pickup}
      userRole={profile?.role ?? "recipient"}
      initialListings={listings}
      initialSource={source}
      initialNowIso={nowIso}
    />
  );
}
