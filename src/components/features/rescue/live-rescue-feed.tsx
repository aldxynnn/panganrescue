"use client";

import { RescueWorkspace } from "@/components/features/rescue/rescue-workspace";
import type { UserRole } from "@/types/database";

interface LiveRescueFeedProps {
  userRole: UserRole;
}

export function LiveRescueFeed({ userRole }: LiveRescueFeedProps) {
  return <RescueWorkspace mode="dashboard" userRole={userRole} />;
}
