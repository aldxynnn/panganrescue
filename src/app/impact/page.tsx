import type { Metadata } from "next";
import { ImpactDashboard } from "@/components/features/impact/impact-dashboard";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { fetchPublicImpactSummary } from "@/services/impact";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Live Public Impact",
  description:
    "Live verified food surplus weight rescued, meal portions delivered, CO2e avoided, and street-outreach impact ledger.",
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

export default async function PublicImpactPage() {
  const [impactResult, isAuthenticated] = await Promise.all([
    fetchPublicImpactSummary(),
    hasSignedInSession(),
  ]);

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/impact" isAuthenticated={isAuthenticated} />
      <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <ImpactDashboard
          initialSummary={impactResult.summary}
          initialSource={impactResult.source}
        />
      </main>
      <PublicFooter />
    </div>
  );
}
