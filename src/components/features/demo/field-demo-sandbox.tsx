"use client";

import { FileDown, ScanSearch, Truck } from "lucide-react";
import { useMemo, useState } from "react";
import { ClaimsTrackerView } from "@/components/features/claims/claims-tracker-view";
import { DashboardOverviewView } from "@/components/features/dashboard/dashboard-overview-view";
import { CourierDeliveriesView } from "@/components/features/deliveries/courier-deliveries-view";
import { CreateListingForm } from "@/components/features/listings/create-listing-form";
import { DonorListingsView } from "@/components/features/listings/donor-listings-view";
import { Badge } from "@/components/ui/badge";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";
import type { EnrichedClaim } from "@/services/claims";
import type { EnrichedSurplusListing } from "@/services/listings";

type SandboxTab = "ai" | "courier" | "esg";

function buildDemoFixtures(nowIso: string): {
  activeClaim: EnrichedClaim;
  enRouteCourierClaim: EnrichedClaim;
  pickedUpCourierClaim: EnrichedClaim;
  donorListings: EnrichedSurplusListing[];
} {
  const nowMs = Date.parse(nowIso);
  const safeUntilSoon = new Date(nowMs + 95 * 60_000).toISOString();
  const safeUntilLater = new Date(nowMs + 220 * 60_000).toISOString();
  const deliveredAt = new Date(nowMs - 3 * 3600_000).toISOString();

  const donorProfile = {
    id: "11111111-1111-4111-8111-111111111101",
    full_name: "Chef Hendra Wijaya",
    organization_name: "Hotel Aryaduta Menteng",
    organization_type: "hotel" as const,
    verified: true,
    phone: "0812-3456-7890",
    address: "Jl. Prajurit KKO Usman dan Harun No. 44, Menteng, Jakarta Pusat",
    latitude: -6.1823,
    longitude: 106.8342,
  };

  const recipientProfile = {
    id: "22222222-2222-4222-8222-222222222201",
    full_name: "Dimas Prasetyo",
    organization_name: "Komunitas Relawan Nasi Malam Dukuh Atas",
    organization_type: "street_outreach" as const,
    verified: true,
    phone: "0813-9876-5432",
    address: "Stasiun Sudirman / Dukuh Atas, Jakarta Pusat",
    latitude: -6.2022,
    longitude: 106.8229,
  };

  const courierProfile = {
    id: "33333333-3333-4333-8333-333333333301",
    full_name: "Rizky Pratama",
    organization_name: "Relawan Kurir Jabodetabek",
    organization_type: "individual" as const,
    verified: true,
    phone: "+62 815-1122-3344",
    address: "Jakarta Pusat",
    latitude: -6.1912,
    longitude: 106.8285,
  };

  const enRouteListing = {
    id: "aaaa1111-1111-4111-8111-111111111101",
    donor_id: donorProfile.id,
    title: "Nasi Box Banquet & Ayam Panggang Menteng",
    food_category: "prepared_meal",
    storage_type: "chilled" as const,
    quantity_portions: 60,
    weight_kg: 24.0,
    safe_until: safeUntilSoon,
    status: "claimed" as const,
    effective_status: "claimed" as const,
    visual_urgency: "critical" as const,
    remaining_ms: 95 * 60_000,
    pickup_address: "Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat",
    latitude: -6.1823,
    longitude: 106.8342,
    image_url: null,
    safety_notes: "Terbungkus food-grade box, suhu simpan terjaga 4C.",
  };

  const pickedUpListing = {
    id: "aaaa1111-1111-4111-8111-111111111102",
    donor_id: donorProfile.id,
    title: "Roti Brioche & Croissant Sore Menteng",
    food_category: "bakery",
    storage_type: "ambient" as const,
    quantity_portions: 45,
    weight_kg: 13.5,
    safe_until: safeUntilLater,
    status: "picked_up" as const,
    effective_status: "picked_up" as const,
    visual_urgency: "urgent" as const,
    remaining_ms: 220 * 60_000,
    pickup_address: "Pintu Samping Hotel Aryaduta Menteng, Jakarta Pusat",
    latitude: -6.1823,
    longitude: 106.8342,
    image_url: null,
    safety_notes: "Mengandung susu & gluten, tersegel rapi.",
  };

  const activeClaim: EnrichedClaim = {
    id: "cccc1111-1111-4111-8111-111111111101",
    listing_id: enRouteListing.id,
    recipient_id: recipientProfile.id,
    courier_id: courierProfile.id,
    claimed_portions: 60,
    handover_code: "PR-A1B2C3",
    status: "en_route",
    safety_checklist: {
      packaging_intact: false,
      no_spoilage_odor: false,
      temperature_verified: false,
    },
    pickup_photo_url: null,
    delivery_photo_url: null,
    claimed_at: nowIso,
    delivered_at: null,
    listing: enRouteListing,
    donor: donorProfile,
    recipient: recipientProfile,
    courier: courierProfile,
  };

  const enRouteCourierClaim: EnrichedClaim = {
    ...activeClaim,
    id: "cccc1111-1111-4111-8111-111111111102",
    handover_code: "",
  };

  const pickedUpCourierClaim: EnrichedClaim = {
    id: "cccc1111-1111-4111-8111-111111111103",
    listing_id: pickedUpListing.id,
    recipient_id: recipientProfile.id,
    courier_id: courierProfile.id,
    claimed_portions: 45,
    handover_code: "",
    status: "picked_up",
    safety_checklist: {
      packaging_intact: true,
      no_spoilage_odor: true,
      temperature_verified: true,
    },
    pickup_photo_url: null,
    delivery_photo_url: null,
    claimed_at: nowIso,
    delivered_at: null,
    listing: pickedUpListing,
    donor: donorProfile,
    recipient: recipientProfile,
    courier: courierProfile,
  };

  const donorListings: EnrichedSurplusListing[] = [
    {
      id: "dddd1111-1111-4111-8111-111111111101",
      donor_id: donorProfile.id,
      title: "Nasi Box Banquet & Ayam Panggang Menteng",
      food_category: "prepared_meal",
      storage_type: "chilled",
      quantity_portions: 80,
      weight_kg: 32.0,
      safe_until: deliveredAt,
      status: "delivered",
      effective_status: "delivered",
      visual_urgency: "expired",
      remaining_ms: 0,
      pickup_address: "Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat",
      location: null,
      latitude: -6.1823,
      longitude: 106.8342,
      image_url: null,
      safety_notes: "Terbungkus food-grade box, suhu simpan terjaga 4C.",
      created_at: deliveredAt,
      updated_at: deliveredAt,
      donor: donorProfile,
      active_claim: {
        id: "eeee1111-1111-4111-8111-111111111101",
        handover_code: "PR-ESG101",
        status: "delivered",
        claimed_portions: 80,
        recipient_id: recipientProfile.id,
        courier_id: courierProfile.id,
        delivered_at: deliveredAt,
      },
    },
    {
      id: "dddd1111-1111-4111-8111-111111111102",
      donor_id: donorProfile.id,
      title: "Paket Sayur Segar & Buah Potong Menteng",
      food_category: "produce",
      storage_type: "chilled",
      quantity_portions: 50,
      weight_kg: 20.0,
      safe_until: deliveredAt,
      status: "delivered",
      effective_status: "delivered",
      visual_urgency: "expired",
      remaining_ms: 0,
      pickup_address: "Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat",
      location: null,
      latitude: -6.1823,
      longitude: 106.8342,
      image_url: null,
      safety_notes: "Krat bersih suhu 4C.",
      created_at: deliveredAt,
      updated_at: deliveredAt,
      donor: donorProfile,
      active_claim: {
        id: "eeee1111-1111-4111-8111-111111111102",
        handover_code: "PR-ESG202",
        status: "delivered",
        claimed_portions: 50,
        recipient_id: recipientProfile.id,
        courier_id: courierProfile.id,
        delivered_at: deliveredAt,
      },
    },
  ];

  return {
    activeClaim,
    enRouteCourierClaim,
    pickedUpCourierClaim,
    donorListings,
  };
}

export function FieldDemoSandbox({ initialNowIso }: { initialNowIso: string }) {
  const { dict } = useI18n();
  const [activeTab, setActiveTab] = useState<SandboxTab>("ai");

  const fixtures = useMemo(() => buildDemoFixtures(initialNowIso), [initialNowIso]);

  const tabs: readonly { id: SandboxTab; label: string; icon: typeof ScanSearch }[] = [
    { id: "ai", label: dict.demo.tabAi, icon: ScanSearch },
    { id: "courier", label: dict.demo.tabCourier, icon: Truck },
    { id: "esg", label: dict.demo.tabEsg, icon: FileDown },
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="brand" className="font-mono uppercase tracking-wider">
            {dict.demo.eyebrow}
          </Badge>
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
          {dict.demo.title}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">{dict.demo.subtitle}</p>
        <p className="rounded-md border border-border bg-subtle px-3 py-2 text-xs text-ink-secondary">
          {dict.demo.notice}
        </p>
      </div>

      {/* Tab Navigation */}
      <div
        role="tablist"
        aria-label={dict.demo.eyebrow}
        className="flex flex-wrap gap-2 border-b border-border pb-3"
      >
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`demo-tab-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "inline-flex min-h-[42px] items-center gap-2 rounded-md border px-3.5 text-sm font-semibold transition-colors",
                active
                  ? "border-brand bg-brand text-white"
                  : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === "ai" ? (
        <CreateListingForm
          demoMode
          defaultAddress="Loading Dock B, Hotel Aryaduta Menteng, Jakarta Pusat"
        />
      ) : null}

      {activeTab === "courier" ? (
        <div className="space-y-10">
          <ClaimsTrackerView demoMode initialDemoClaims={[fixtures.activeClaim]} />
          <div className="border-t border-border pt-8">
            <CourierDeliveriesView
              demoMode
              initialDemoMyDeliveries={[
                fixtures.enRouteCourierClaim,
                fixtures.pickedUpCourierClaim,
              ]}
              initialDemoAvailable={[]}
            />
          </div>
        </div>
      ) : null}

      {activeTab === "esg" ? (
        <div className="space-y-10">
          <DashboardOverviewView
            role="donor"
            activeListings={[]}
            tasks={[]}
            activeCount={0}
            assignedCount={null}
            pendingCount={null}
            queueCount={null}
            deliveredCount={2}
            loadError={false}
            initialNowIso={initialNowIso}
            donorOrganization="Hotel Aryaduta Menteng"
            donorCoordinator="Chef Hendra Wijaya"
            donorDeliveredListings={fixtures.donorListings}
          />
          <div className="border-t border-border pt-8">
            <DonorListingsView demoMode initialDemoListings={fixtures.donorListings} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
