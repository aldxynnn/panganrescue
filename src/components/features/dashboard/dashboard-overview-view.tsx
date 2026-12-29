"use client";

import {
  ArrowRight,
  ArrowUpRight,
  FileDown,
  Loader2,
  Salad,
  Bike,
  ClipboardCheck,
  ShieldCheck,
  Soup,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { UrgentSurplusAlertControl } from "@/components/features/alerts/urgent-surplus-alert-control";
import { LiveCountdownBadge } from "@/components/features/countdown/live-countdown-badge";
import Image from "next/image";
import { MealPhoto } from "@/components/features/brand/meal-photo";
import { Button } from "@/components/ui/button";

import { buildSummaryEsgData, type EsgSourceListing } from "@/lib/domain/esg-certificate";
import { useI18n } from "@/lib/i18n/i18n-provider";

import { downloadEsgCertificatePdf } from "@/lib/pdf/esg-pdf-generator";
import type { StorageType, UserRole } from "@/types/database";

export interface DashboardOverviewListing {
  id: string;
  title: string;
  food_category: string;
  image_url: string | null;
  task?: string;
  storage_type: StorageType;
  quantity_portions: number;
  weight_kg: number;
  safe_until: string;
  pickup_address: string;
}

export interface DashboardOverviewViewProps {
  role: UserRole;
  activeListings: readonly DashboardOverviewListing[];

  tasks: readonly DashboardOverviewListing[];
  activeCount: number | null;
  assignedCount: number | null;
  queueCount: number | null;
  pendingCount: number | null;
  deliveredCount: number | null;
  loadError: boolean;
  initialNowIso: string;
  donorOrganization?: string | null;
  donorCoordinator?: string | null;
  donorDeliveredListings?: readonly EsgSourceListing[];
}

export function DashboardOverviewView({
  role,
  activeListings,
  tasks,
  activeCount,
  assignedCount,
  queueCount,
  pendingCount,
  deliveredCount,
  loadError,
  initialNowIso,
  donorOrganization = null,
  donorCoordinator = null,
  donorDeliveredListings = [],
}: DashboardOverviewViewProps) {
  const { locale, dict } = useI18n();

  const [downloadingSummary, setDownloadingSummary] = useState(false);

  const showDonorEsgSummary = role === "donor" || role === "admin";
  const showUrgentAlerts = role === "recipient" || role === "courier" || role === "admin";

  async function handleDownloadEsgSummary() {
    setDownloadingSummary(true);
    try {
      const payload = buildSummaryEsgData({
        listings: donorDeliveredListings,
        donorOrganization,
        donorCoordinator,
        locale,
      });
      await downloadEsgCertificatePdf(payload);
    } finally {
      setDownloadingSummary(false);
    }
  }

  const id = locale === "id",
    donor = role === "donor",
    admin = role === "admin",
    courier = role === "courier",
    recipient = role === "recipient";
  const links = {
    listings: "/dashboard/listings",
    claims: "/dashboard/claims",
    new: "/dashboard/listings/new",
    admin: "/dashboard/admin",
    rescue: "/dashboard/rescue",
    deliveries: "/dashboard/deliveries",
  };
  const config = {
    donor: {
      scene: "kitchen",
      lead: id ? "Dari dapur," : "From your kitchen,",
      end: id ? "untuk sesama." : "with care.",
      href: links.new,
      cta: id ? "Bagikan makanan" : "Share food",
      title: id ? "Dari dapur Anda" : "From your kitchen",
      more: links.listings,
    },
    recipient: {
      scene: "arrival",
      lead: id ? "Ada tempat" : "At the table",
      end: id ? "di meja." : "together.",
      href: assignedCount ? links.claims : links.rescue,
      cta: assignedCount ? dict.nav.myClaims : id ? "Cari makanan" : "Find food",
      title: assignedCount
        ? id
          ? "Menunggu kiriman"
          : "Incoming deliveries"
        : id
          ? "Siap diklaim"
          : "Ready to claim",
      more: assignedCount ? links.claims : links.rescue,
    },
    courier: {
      scene: "ride",
      lead: id ? "Siap untuk" : "Ready for",
      end: id ? "berangkat?" : "the road?",
      href: links.deliveries,
      cta: id ? "Buka pengiriman" : "Open deliveries",
      title: id ? "Jadwal jemput" : "Pickup queue",
      more: links.deliveries,
    },
    admin: {
      scene: "kitchen",
      lead: id ? "Jaga setiap" : "Follow every",
      end: id ? "perjalanan." : "journey.",
      href: links.admin,
      cta: id ? "Verifikasi mitra" : "Review partners",
      title: id ? "Prioritas penyaluran" : "Dispatch priorities",
      more: links.listings,
    },
  }[role];
  const meals = (courier || (recipient && assignedCount) ? tasks : activeListings).slice(0, 6);
  const metrics = [
    {
      label: courier
        ? id
          ? "Siap dijemput"
          : "Ready to collect"
        : donor
          ? id
            ? "Donasi aktif"
            : "Active donations"
          : id
            ? "Penawaran aktif"
            : "Available offers",
      value: courier ? queueCount : activeCount,
      href: courier ? links.deliveries : donor || admin ? links.listings : links.rescue,
      Icon: courier ? Bike : Salad,
    },
    {
      label: admin
        ? id
          ? "Perlu verifikasi"
          : "Pending review"
        : courier
          ? id
            ? "Tugas saya"
            : "My trips"
          : id
            ? "Klaim aktif"
            : "Active claims",
      value: admin ? pendingCount : assignedCount,
      href: admin ? links.admin : courier ? links.deliveries : links.claims,
      Icon: admin ? ShieldCheck : ClipboardCheck,
    },
    {
      label: id ? "Sudah diterima" : "Delivered",
      value: deliveredCount,
      href: donor ? links.listings : links.claims,
      Icon: Soup,
    },
  ].filter((_, i) => !donor || i !== 1);
  return (
    <div className="pr-home">
      <section className="pr-welcome">
        <Image
          src={"/brand/" + config.scene + ".webp"}
          alt=""
          fill
          priority
          unoptimized
          className="object-cover"
        />
        <div>
          <p>
            {dict.common.roles[role]} · {donorOrganization}
          </p>
          <h1>
            {config.lead} <em>{config.end}</em>
          </h1>
          <Link href={config.href} className="pr-yellow">
            {config.cta}
            <ArrowRight size={18} />
          </Link>
        </div>
      </section>
      <div className="pr-metrics">
        {metrics.map(({ label, href, value, Icon }) => (
          <Link key={label} href={href}>
            <Icon size={20} />
            <strong>{value ?? "–"}</strong>
            <span>{label}</span>
          </Link>
        ))}
      </div>
      {loadError && (
        <p role="alert" className="text-sm text-status-criticalInk">
          {id
            ? "Beberapa data belum berhasil dimuat. Muat ulang halaman untuk mencoba lagi."
            : "Some records could not be loaded. Reload to try again."}
        </p>
      )}
      <div className="pr-desk">
        <section>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h2>{config.title}</h2>
            <Link
              href={config.more}
              className="text-sm text-brand font-bold inline-flex gap-1 items-center"
            >
              {id ? "Lihat semua" : "See all"}
              <ArrowUpRight size={16} />
            </Link>
          </div>
          {meals.length ? (
            meals.map((meal) => (
              <Link
                href={
                  recipient && !assignedCount
                    ? links.rescue + "?city=custom&listing=" + encodeURIComponent(meal.id)
                    : config.more
                }
                key={meal.id}
                className="pr-line"
              >
                <div className="pr-crop">
                  <MealPhoto meal={meal} sizes="80px" illustration="" />
                </div>
                <div className="min-w-0">
                  <h3>{meal.title}</h3>
                  <p>
                    {meal.quantity_portions} {dict.common.portionsUnit} ·{" "}
                    {meal.task
                      ? meal.task === "claimed"
                        ? id
                          ? "Menunggu kurir"
                          : "Awaiting courier"
                        : meal.task === "en_route"
                          ? id
                            ? "Menuju dapur"
                            : "Heading to pickup"
                          : id
                            ? "Dalam perjalanan"
                            : "On the way"
                      : dict.common.storageTypes[meal.storage_type]}
                  </p>
                  <p className="truncate">{meal.pickup_address}</p>
                </div>
                <LiveCountdownBadge
                  safeUntil={meal.safe_until}
                  initialNowIso={initialNowIso}
                  showTierLabel={false}
                />
              </Link>
            ))
          ) : (
            <div className="pr-blank">
              <Soup size={30} />
              <p>
                {donor
                  ? id
                    ? "Bagikan makanan pertama Anda agar penerima bisa menemukannya."
                    : "Post food to make it visible to recipients."
                  : courier
                    ? id
                      ? "Belum ada tugas jemput. Cek lagi nanti."
                      : "No pickups yet. Check back soon."
                    : id
                      ? "Belum ada makanan yang tersedia."
                      : "No food is available yet."}
              </p>
              <Link href={config.href} className="font-bold underline">
                {config.cta}
              </Link>
            </div>
          )}
        </section>
        <aside className="space-y-4 min-w-0">
          {showDonorEsgSummary && (
            <div className="pr-slip">
              <p className="pr-kicker">{id ? "Jejak porsi" : "Portion trail"}</p>
              <h2>{id ? "Laporan dampak" : "Impact report"}</h2>
              <p className="text-sm mb-4">
                {donorDeliveredListings.length
                  ? donorDeliveredListings.length +
                    (id ? " donasi terakhir yang diterima." : " recent completed donations.")
                  : id
                    ? "Laporan tersedia setelah makanan diterima."
                    : "Reports appear after delivery."}
              </p>
              <Button
                type="button"
                data-testid="download-esg-summary-btn"
                disabled={downloadingSummary || !donorDeliveredListings.length}
                onClick={() => void handleDownloadEsgSummary()}
              >
                {downloadingSummary ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <FileDown size={16} />
                )}{" "}
                {downloadingSummary
                  ? dict.dashboard.esgDownloading
                  : dict.dashboard.downloadEsgSummary}
              </Button>
            </div>
          )}
          {admin && (
            <div className="pr-slip">
              <h2>{id ? "Operasional" : "Operations"}</h2>
              {[
                [links.claims, dict.nav.claims],
                [links.new, dict.nav.postSurplus],
                [links.admin + "?tab=audit", id ? "Riwayat aktivitas" : "Activity log"],
              ].map(([href, label]) => (
                <Link
                  key={href}
                  className="flex justify-between text-sm border-t border-border py-3"
                  href={href!}
                >
                  {label}
                  <ArrowUpRight size={16} />
                </Link>
              ))}
            </div>
          )}
          {showUrgentAlerts && <UrgentSurplusAlertControl rescueHref={links.rescue} />}
        </aside>
      </div>
    </div>
  );
}
