import type { Metadata } from "next";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";
import { PrivacyContent } from "@/components/features/legal/privacy-content";
import { isSupabaseConfigured } from "@/lib/env";
import { createServerSupabaseClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy & Terms",
  description:
    "Zero-PII public transparency ledger, PostGIS coordinate usage, food safety compliance, and operational terms for PanganRescue.",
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

export default async function PrivacyPage() {
  const isAuthenticated = await hasSignedInSession();

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/privacy" isAuthenticated={isAuthenticated} />
      <PrivacyContent />
      <PublicFooter />
    </div>
  );
}
