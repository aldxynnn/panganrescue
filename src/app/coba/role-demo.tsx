"use client";
import Image from "next/image";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  RotateCcw,
  ShieldCheck,
  Bike,
  HandHeart,
  Utensils,
} from "lucide-react";
import { useReducer, useState, useRef } from "react";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { ThemeToggle } from "@/components/features/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { foods, initial, simulate, type Food } from "./simulation";

const roles = {
  donor: {
    name: ["Donatur", "Donor"],
    icon: Utensils,
    photo: "kitchen",
    description: [
      "Bagikan makanan berlebih dari Dapur Kita.",
      "Share surplus meals from Dapur Kita.",
    ],
  },
  receiver: {
    name: ["Penerima", "Recipient"],
    icon: HandHeart,
    photo: "rice",
    description: ["Klaim donasi untuk Rumah Harapan.", "Claim donations for Rumah Harapan."],
  },
  courier: {
    name: ["Kurir", "Courier"],
    icon: Bike,
    photo: "ride",
    description: ["Jemput dan antar donasi ke penerima.", "Pick up and deliver donations."],
  },
  admin: {
    name: ["Admin", "Admin"],
    icon: ShieldCheck,
    photo: "arrival",
    description: ["Tinjau dan verifikasi calon mitra.", "Review and verify new partners."],
  },
};
type Role = keyof typeof roles;
const stages = {
  available: ["Tersedia", "Available"],
  claimed: ["Menunggu kurir", "Awaiting courier"],
  assigned: ["Siap dijemput", "Ready for pickup"],
  picked: ["Dalam perjalanan", "In transit"],
  delivered: ["Terkirim", "Delivered"],
};
const actions = {
  available: ["Klaim donasi", "Claim donation"],
  claimed: ["Ambil tugas", "Accept job"],
  assigned: ["Konfirmasi jemput", "Confirm pickup"],
  picked: ["Konfirmasi tiba", "Confirm delivery"],
};
const panel = "rounded-3xl border border-border bg-surface p-5 sm:p-6";
export function RoleDemo() {
  const { locale } = useI18n();
  const lang = locale === "id" ? 0 : 1;
  const t = (id: string, en: string) => (lang === 0 ? id : en);
  const [state, dispatch] = useReducer(simulate, initial);
  const [role, setRole] = useState<Role | null>(null);
  const [food, setFood] = useState<Food>("cakes");
  const [count, setCount] = useState("20");
  const heading = useRef<HTMLHeadingElement>(null);
  function choose(next: Role | null) {
    setRole(next);
    window.requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      window.scrollTo(0, 0);
    });
  }
  const nextRole = role === "donor" ? "receiver" : role === "receiver" ? "courier" : "admin";
  const visible = state.batches.filter((b) =>
    role === "donor"
      ? b.from === "Dapur Kita"
      : role === "courier"
        ? b.stage !== "available"
        : true,
  );
  const delivered = state.batches.reduce(
    (sum, b) => sum + (b.stage === "delivered" ? b.count : 0),
    0,
  );
  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-8">
        <PanganRescueLogo size="sm" />
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 pb-12 sm:px-8">
        <div className="flex items-center justify-between border-t border-border py-3">
          {role ? (
            <Button variant="ghost" className="px-1" onClick={() => choose(null)}>
              <ArrowLeft size={16} />
              {t("Ganti peran", "Switch role")}
            </Button>
          ) : (
            <Button asChild variant="ghost" className="px-1">
              <a href="/login">
                <ArrowLeft size={16} />
                {t("Kembali ke halaman masuk", "Back to sign in")}
              </a>
            </Button>
          )}
          {state !== initial && (
            <Button
              variant="ghost"
              className="px-1"
              onClick={() => {
                if (
                  window.confirm(
                    t("Hapus progres simulasi semua peran?", "Reset progress for all roles?"),
                  )
                ) {
                  dispatch({ type: "reset" });
                  setFood("cakes");
                  setCount("20");
                  choose(null);
                }
              }}
            >
              <RotateCcw size={16} />
              {t("Ulangi", "Reset")}
            </Button>
          )}
        </div>
        <div className="mb-6 text-center sm:mb-9 sm:mt-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-[#ffda70] px-3 py-1 text-xs font-bold text-[#103d2c]">
            <span className="size-2 rounded-full bg-current" />
            {t("Mode simulasi", "Simulation")}
          </span>
          <h1
            ref={heading}
            tabIndex={-1}
            className="mt-4 font-display text-4xl font-medium tracking-tight outline-none sm:text-6xl"
          >
            {role ? roles[role].name[lang] : t("Pilih peranmu", "Choose your role")}
          </h1>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-ink-secondary sm:text-base">
            {role
              ? roles[role].description[lang]
              : t(
                  "Coba semua peran dengan data contoh. Progres hanya berlaku di tab ini dan hilang saat halaman dimuat ulang.",
                  "Explore every role with sample data. Progress stays in this tab and resets on reload.",
                )}
          </p>
        </div>
        {!role ? (
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-5">
            {(Object.keys(roles) as Role[]).map((key) => {
              const { icon: Icon, name, photo, description } = roles[key];
              return (
                <button
                  key={key}
                  aria-label={name[lang]}
                  onClick={() => choose(key)}
                  className="group relative flex items-center gap-4 overflow-hidden rounded-3xl border border-border bg-surface text-left transition hover:border-brand focus-visible:ring-2 focus-visible:ring-brand sm:gap-6"
                >
                  <span className="relative min-h-28 w-[29%] shrink-0 self-stretch sm:min-h-48 sm:w-[36%]">
                    <Image
                      src={"/brand/" + photo + ".webp"}
                      alt=""
                      fill
                      unoptimized
                      className="object-cover motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover:scale-105"
                    />
                  </span>
                  <span className="py-4 pr-6">
                    <Icon size={22} className="mb-3 hidden sm:block" />
                    <span className="block font-display text-2xl font-semibold tracking-tight sm:text-3xl">
                      {name[lang]}
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-ink-secondary">
                      {description[lang]}
                    </span>
                  </span>
                  <ArrowUpRight className="absolute right-3 top-4 size-4 sm:right-5 sm:top-5 sm:size-5" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-4">
            {role === "donor" && (
              <form
                className={panel + " space-y-4"}
                onSubmit={(e) => {
                  e.preventDefault();
                  dispatch({ type: "publish", food, count: Number(count) });
                }}
              >
                <fieldset>
                  <legend className="mb-3 text-sm font-bold">
                    {t("Pilih makanan", "Choose food")}
                  </legend>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {(Object.keys(foods) as Food[]).map((key) => (
                      <button
                        type="button"
                        aria-pressed={food === key}
                        key={key}
                        onClick={() => setFood(key)}
                        className="overflow-hidden rounded-2xl border border-border pb-2 text-sm font-semibold aria-pressed:bg-subtle aria-pressed:ring-2 aria-pressed:ring-brand"
                      >
                        <Image
                          src={"/brand/" + key + ".webp"}
                          alt=""
                          unoptimized
                          width={160}
                          height={96}
                          className="mb-2 h-20 w-full object-cover"
                        />
                        {foods[key][lang]}
                      </button>
                    ))}
                  </div>
                </fieldset>
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-32 flex-1 text-sm font-bold">
                    {t("Jumlah porsi", "Portions")}
                    <Input
                      className="mt-2"
                      type="number"
                      min={1}
                      max={100}
                      required
                      value={count}
                      onChange={(e) => setCount(e.target.value)}
                    />
                  </label>
                  <Button>{t("Terbitkan donasi", "Publish donation")}</Button>
                </div>
              </form>
            )}
            {role === "admin" ? (
              <>
                <p className="text-sm font-semibold" role="status">
                  {t("Porsi terkirim", "Portions delivered")} · {delivered}
                </p>
                {state.partners.map((p) => (
                  <article
                    className={panel + " flex flex-wrap items-center justify-between gap-4"}
                    key={p.name}
                  >
                    <div>
                      <h2 className="font-bold">{p.name}</h2>
                      <p className="mt-1 text-sm text-ink-secondary">
                        {t("Donatur", "Donor")} · {p.district}
                      </p>
                      <p className="mt-2 text-sm">
                        {p.complete
                          ? t("Dokumen lengkap", "Complete documents")
                          : t("Bukti alamat belum ada", "Missing proof of address")}
                      </p>
                    </div>
                    {p.decision === "pending" ? (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="outline"
                          onClick={() =>
                            dispatch({ type: "review", name: p.name, decision: "revision" })
                          }
                        >
                          {t("Minta revisi", "Request changes")}
                        </Button>
                        <Button
                          disabled={!p.complete}
                          onClick={() =>
                            dispatch({ type: "review", name: p.name, decision: "approved" })
                          }
                        >
                          {t("Verifikasi", "Verify")}
                        </Button>
                      </div>
                    ) : (
                      <span role="status" className="flex items-center gap-2 text-sm font-bold">
                        <Check size={18} />
                        {p.decision === "approved"
                          ? t("Terverifikasi", "Verified")
                          : t("Revisi diminta", "Changes requested")}
                      </span>
                    )}
                  </article>
                ))}
              </>
            ) : (
              <section aria-live="polite" className="space-y-3">
                {role === "donor" && visible.length > 0 && (
                  <p className="text-sm font-semibold">
                    {t("Donasi Dapur Kita", "Dapur Kita donations")} · {visible.length}
                  </p>
                )}
                {visible.map((b) => {
                  const stage = b.stage;
                  const actionable =
                    role === "receiver"
                      ? stage === "available"
                      : role === "courier" && stage !== "available";
                  return (
                    <article className={panel + " flex flex-wrap items-center gap-4"} key={b.id}>
                      <Image
                        src={"/brand/" + b.food + ".webp"}
                        alt=""
                        width={88}
                        height={88}
                        unoptimized
                        className="size-16 rounded-2xl object-cover sm:size-24"
                      />
                      <div className="min-w-36 flex-1">
                        <p className="mb-1 text-xs font-bold text-brand">{stages[stage][lang]}</p>
                        <h2 className="font-bold">
                          {foods[b.food][lang]} · {b.count}{" "}
                          {t("porsi", b.count === 1 ? "portion" : "portions")}
                        </h2>
                        <p className="mt-1 text-sm text-ink-secondary">
                          {b.from}
                          {stage !== "available" && " → Rumah Harapan"}
                        </p>
                      </div>
                      {actionable && stage !== "delivered" && (
                        <Button
                          className="w-full sm:w-auto"
                          onClick={() => dispatch({ type: "advance", id: b.id, from: stage })}
                        >
                          {actions[stage][lang]}
                        </Button>
                      )}
                    </article>
                  );
                })}
              </section>
            )}
            {role !== "admin" && visible.length > 0 && (
              <div className="text-center">
                <Button variant="outline" onClick={() => choose(nextRole)}>
                  {t("Lanjut sebagai ", "Continue as ")}
                  {roles[nextRole].name[lang]}
                  <ArrowUpRight size={16} />
                </Button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
