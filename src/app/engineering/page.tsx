import type { Metadata } from "next";
import { EngineeringShowcase } from "@/components/features/engineering/engineering-showcase";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";
import { collectSystemHealth } from "@/lib/domain/health";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: "Interactive Engineering Showcase",
  description:
    "Live PostGIS telemetry, atomic FOR UPDATE concurrency race simulator, and defense-in-depth security controls powering PanganRescue.",
};

async function hasSignedInSession(): Promise<boolean> {
  if (!isSupabaseConfigured()) {
    return false;
  }
  try {
    const supabase = await createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

export default async function EngineeringShowcasePage() {
  const [initialHealth, isAuthenticated] = await Promise.all([
    collectSystemHealth(),
    hasSignedInSession(),
  ]);

  return (
    <div className="flex min-h-svh w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/engineering" isAuthenticated={isAuthenticated} />
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <EngineeringShowcase initialHealth={initialHealth} />
      </main>
      <PublicFooter />
    </div>
  );
}
