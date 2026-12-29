"use client";
import { ArrowLeft, ArrowRight, ArrowUpRight, CheckCircle2, MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { LiveRescuePreview } from "./live-rescue-preview";
import { formatImpactMetric } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { NearbySurplusListing } from "@/services/matching";
import type { PublicImpactTotals } from "@/types/database";

export interface LandingContentProps {
  totals: PublicImpactTotals;
  displayedUrgentCount: number;
  listings: readonly NearbySurplusListing[];
  listingsSource: "demo" | "supabase";
  initialNowIso: string;
  authenticated: boolean;
  canDonate: boolean;
  impactDemo: boolean;
}
export function LandingContent({
  totals,
  displayedUrgentCount,
  listings,
  listingsSource,
  initialNowIso,
  authenticated,
  canDonate,
  impactDemo,
}: LandingContentProps) {
  const { dict, locale } = useI18n(),
    id = locale === "id";
  const [scene, setScene] = useState(0);
  const [packages, setPackages] = useState(1);
  const portions = packages * 12;
  const story = id
    ? [
        [
          "Dapur Menteng",
          "Setiap porsi",
          "punya tujuan.",
          "Salurkan makanan berlebih ke komunitas terdekat. Pantau perjalanannya sampai diterima.",
          "Dari dapur",
          "Bagikan makanan",
        ],
        [
          "Dalam perjalanan",
          "Menuju",
          "Cikini.",
          "Setelah memeriksa makanan dan memindai kode jemput, kurir membawa " +
            portions +
            " porsi ke Komunitas Cikini.",
          "Di perjalanan",
          "Ikuti pengantaran",
        ],
        [
          "Komunitas Cikini",
          portions + " porsi",
          "sudah sampai.",
          "Dapur Menteng menerima bukti penyaluran. " +
            (36 - portions
              ? "Sisa " + (36 - portions) + " porsi masih bisa dibagikan."
              : "Seluruh porsi sudah diterima."),
          "Sampai tujuan",
          "Lihat bukti",
        ],
      ]
    : [
        [
          "Menteng Kitchen",
          "Every portion",
          "has a purpose.",
          "Share surplus food with a nearby community. Follow its journey from kitchen to handover.",
          "The kitchen",
          "Share food",
        ],
        [
          "On the road",
          "On the way",
          "to Cikini.",
          "After checking the food and scanning the pickup code, a courier sets off with " +
            portions +
            " portions for Cikini.",
          "In transit",
          "Follow delivery",
        ],
        [
          "Cikini community",
          portions + " portions",
          "delivered.",
          "The kitchen gets proof of delivery. " +
            (36 - portions
              ? 36 - portions + " portions are still available."
              : "All portions have been delivered."),
          "Delivered",
          "View receipt",
        ],
      ];
  const [location, title, accent, copy, , cta] = story[scene]!;
  const stats = [
    [dict.landing.kpiPortions, formatImpactMetric(totals.total_portions, "portions")],
    [dict.landing.kpiWeight, formatImpactMetric(totals.total_weight_kg, "weight") + " kg"],
    [dict.landing.kpiCo2, formatImpactMetric(totals.total_co2_saved_kg, "co2") + " kg"],
    [dict.landing.kpiRescues, formatImpactMetric(totals.total_rescues, "count")],
  ];
  return (
    <main>
      <section className="pr-film" aria-label={id ? "Perjalanan makanan" : "A meal's journey"}>
        <Image
          key={scene}
          src={"/brand/" + ["kitchen", "ride", "arrival"][scene] + ".webp"}
          alt=""
          fill
          priority={scene === 0}
          sizes="100vw"
          unoptimized
          className="pr-scene"
        />
        <div className="pr-frame">
          <div className="pr-intro" aria-live="polite" key={scene}>
            <div className="pr-locator">
              <MapPin size={16} aria-hidden />
              {location}
              <span /> {["16.00", "16.24", "16.42"][scene]} WIB
            </div>
            <h1>
              {title} <br />
              <em>
                {accent}
                <svg aria-hidden viewBox="0 0 190 15" preserveAspectRatio="none">
                  <path
                    d="M4 12 Q85 -2 185 8"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    fill="none"
                  />
                </svg>
              </em>
            </h1>
            <p>{copy}</p>
            <div className="pr-acts">
              {scene === 1 ? (
                <button className="pr-yellow" onClick={() => setScene(2)}>
                  {cta}
                  <ArrowRight size={19} />
                </button>
              ) : (
                <Link
                  className="pr-yellow"
                  href={
                    scene === 2
                      ? "#jejak"
                      : authenticated
                        ? canDonate
                          ? "/dashboard/listings/new"
                          : "/dashboard"
                        : "/register?role=donor"
                  }
                >
                  {scene === 0 && authenticated && !canDonate ? dict.nav.console : cta}
                  <ArrowRight size={19} />
                </Link>
              )}
              <Link href="/rescue">
                <MapPin size={17} />
                {id ? "Cari makanan" : "Find food"}
              </Link>
            </div>
          </div>
          <div
            className="pr-steps"
            role="group"
            aria-label={id ? "Tahap penyaluran" : "Delivery stages"}
            onKeyDown={(event) => {
              if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              const next =
                (scene + (event.key === "ArrowRight" ? 1 : story.length - 1)) % story.length;
              setScene(next);
              event.currentTarget
                .querySelectorAll<HTMLButtonElement>(":scope > button")
                [next]?.focus();
            }}
          >
            {story.map((slide, i) => (
              <button type="button" key={i} aria-pressed={scene === i} onClick={() => setScene(i)}>
                <i>0{i + 1}</i>
                {slide[4]}
              </button>
            ))}
            <div className="pr-arrows">
              <button
                aria-label={id ? "Sebelumnya" : "Previous"}
                onClick={() => setScene((scene + 2) % 3)}
              >
                <ArrowLeft />
              </button>
              <button
                aria-label={id ? "Berikutnya" : "Next"}
                onClick={() => setScene((scene + 1) % 3)}
              >
                <ArrowRight />
              </button>
            </div>
          </div>
        </div>
      </section>
      <div className="pr-page">
        <section id="cara-kerja" className="pr-explain">
          <div>
            <p className="pr-kicker">{id ? "Cara kerja" : "How it works"}</p>
            <h2>
              {id ? "Satu dapur," : "One kitchen,"}{" "}
              <em>{id ? "banyak penerima." : "many tables."}</em>
            </h2>
            <p className="max-w-md text-ink-secondary">
              {id
                ? "Misalnya, Dapur Menteng membagikan 36 porsi nasi ayam dalam tiga paket. Pilih berapa paket yang diterima Komunitas Cikini."
                : "For example, Menteng Kitchen shares 36 portions in three batches. Choose how many batches the Cikini community receives."}
            </p>
            <div className="my-5 flex flex-wrap gap-2">
              {[1, 2, 3].map((n) => (
                <button
                  className="pr-choice"
                  key={n}
                  aria-pressed={packages === n}
                  onClick={() => setPackages(n)}
                >
                  {n} {id ? "paket" : n === 1 ? "batch" : "batches"}
                </button>
              ))}
            </div>
            <p className="mb-6 text-sm font-semibold" aria-live="polite">
              {36 - portions} {id ? "porsi masih tersedia" : "portions remaining"}
            </p>
            <Link href="/rescue" className="inline-flex items-center gap-2 font-bold text-brand">
              {id ? "Cari makanan terdekat" : "Find food nearby"}
              <ArrowUpRight size={18} />
            </Link>
          </div>
          <article id="jejak" className="pr-ticket">
            <div className="flex items-center justify-between">
              <span className="pr-kicker">
                <CheckCircle2 size={16} />
                {id ? "Contoh bukti" : "Sample receipt"}
              </span>
              <span>PR · 0036</span>
            </div>
            <h3>
              {portions} <em>{dict.common.portionsUnit}</em>
            </h3>
            <p>{id ? "Nasi ayam bakar" : "Grilled chicken rice"}</p>
            <hr />
            <dl>
              {[
                [id ? "Dari" : "From", story[0]![0]],
                [id ? "Penerima" : "Recipient", story[2]![0]],
                [id ? "Dijemput" : "Picked up", "16.24 WIB"],
                [id ? "Diterima" : "Received", "16.42 WIB"],
              ].map(([key, value]) => (
                <div key={key}>
                  <dt>{key}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          </article>
        </section>
        <section className="pr-band">
          <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
            <h2>
              {id ? "Meja" : "Food"} <em>{id ? "berbagi." : "near you."}</em>
            </h2>
            <Link
              className="inline-flex items-center gap-2 text-sm font-bold text-brand"
              href="/rescue"
            >
              {dict.landing.openLiveMap}
              <ArrowRight size={16} />
            </Link>
          </div>
          <LiveRescuePreview
            listings={listings}
            source={listingsSource}
            initialNowIso={initialNowIso}
          />
        </section>
        <section className="pr-band">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2>
              {id ? "Dampak" : "Our"} <em>{id ? "bersama." : "impact."}</em>
            </h2>
            <Link href="/impact" className="inline-flex items-center gap-2 font-bold text-brand">
              {dict.landing.liveImpactLedger}
              <ArrowUpRight size={17} />
            </Link>
          </div>
          <div className="mt-6 grid grid-cols-2 gap-5 sm:grid-cols-4">
            {stats.map(([label, value]) => (
              <div key={label} className="border-t pt-5">
                <strong className="font-display text-3xl font-semibold tracking-tight md:text-4xl">
                  {value}
                </strong>
                <p className="mt-1 text-sm text-ink-secondary">{label}</p>
              </div>
            ))}
          </div>
          <p className="mt-5 text-xs font-semibold text-ink-secondary">
            {impactDemo && (id ? "Data contoh · " : "Sample data · ")}
            {displayedUrgentCount} {dict.landing.urgentActiveSuffix}
          </p>
        </section>
      </div>
    </main>
  );
}
