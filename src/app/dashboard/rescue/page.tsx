import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import { requirePageUser } from "@/lib/auth/page-guard";

export const dynamic = "force-dynamic";

export default async function RescueFeedPage() {
  const { profile } = await requirePageUser("/login");

  return <RescueWorkspace mode="dashboard" userRole={profile?.role ?? "recipient"} />;
}
