"use client";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "./language-toggle";
import { ThemeToggle } from "./theme-toggle";
import { useI18n } from "@/lib/i18n/i18n-provider";

export function PublicHeader({
  activePath,
  isAuthenticated = false,
}: {
  activePath: "/" | "/rescue" | "/impact" | "/engineering" | "/privacy" | "/demo";
  isAuthenticated?: boolean;
}) {
  const { dict } = useI18n();
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  const hero = activePath === "/";
  const links: [string, string][] = [
    ["/rescue", dict.nav.liveMap],
    ["/#cara-kerja", dict.footer.howItWorks],
    ["/impact", dict.footer.impact],
  ];
  const navigation = links.map(([href, title]) => (
    <Link
      key={href}
      href={href}
      onClick={() => setOpen(false)}
      aria-current={activePath === href ? "page" : undefined}
    >
      {title}
    </Link>
  ));
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menu.current?.focus();
      }
    };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [open]);
  return (
    <header className={"pr-header " + (hero ? "is-hero" : "")}>
      <div className="pr-bar">
        <Link href="/" className="inline-flex">
          <PanganRescueLogo />
        </Link>
        <nav className="pr-desktop" aria-label={dict.nav.publicNavAria}>
          {navigation}
        </nav>
        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 lg:flex">
            <LanguageToggle />
            <ThemeToggle />
          </div>
          <Link className="pr-account" href={isAuthenticated ? "/dashboard" : "/login"}>
            {isAuthenticated ? dict.nav.console : dict.nav.signIn}
            <ArrowUpRight size={16} aria-hidden />
          </Link>
          <button
            ref={menu}
            type="button"
            className="grid size-11 place-items-center lg:hidden"
            aria-label={dict.nav.publicNavAria}
            aria-expanded={open}
            aria-controls="site-navigation"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
      </div>
      {open && (
        <div
          id="site-navigation"
          className="absolute inset-x-0 top-full bg-surface px-5 py-4 text-ink-primary shadow-xl lg:hidden"
        >
          <nav
            className="grid gap-1 text-sm font-bold [&>a]:py-3"
            aria-label={dict.nav.mobileNavAria}
          >
            {navigation}
            {!isAuthenticated && <Link href="/register">{dict.nav.joinDispatch}</Link>}
          </nav>
          <div className="mt-3 flex justify-between border-t pt-4">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      )}
    </header>
  );
}
