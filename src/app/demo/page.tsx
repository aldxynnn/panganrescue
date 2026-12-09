import type { Metadata } from "next";
import { Phase2DemoSandbox } from "@/components/features/demo/phase2-demo-sandbox";
import { PublicFooter } from "@/components/features/layout/public-footer";
import { PublicHeader } from "@/components/features/layout/public-header";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Interactive Phase 2 Demo",
  description:
    "Explore PanganRescue v2.0 AI Photo-to-Listing, WhatsApp coordination, QR scanner + Geofenced POD, OSRM ETA routing, and ESG PDF certificates.",
};

export default function Phase2DemoPage() {
  const nowIso = new Date().toISOString();

  return (
    <div className="flex min-h-screen w-full max-w-full flex-col overflow-x-clip bg-canvas text-ink-primary">
      <PublicHeader activePath="/demo" isAuthenticated={false} />
      <main className="mx-auto w-full min-w-0 max-w-6xl flex-1 px-4 py-6 sm:px-6">
        <Phase2DemoSandbox initialNowIso={nowIso} />
      </main>
      <PublicFooter />
    </div>
  );
}
