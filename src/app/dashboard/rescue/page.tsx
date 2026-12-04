import { LiveRescueFeed } from "@/components/features/rescue/live-rescue-feed";
import { requirePageUser } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function RescueFeedPage() {
  const { profile } = await requirePageUser("/login");

  return <LiveRescueFeed userRole={profile?.role ?? "recipient"} />;
}
