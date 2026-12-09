"use client";

import { ArrowRight, BarChart3, Cpu, MapPin } from "lucide-react";
import Link from "next/link";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";

interface PublicHeaderProps {
  activePath: "/" | "/rescue" | "/impact" | "/engineering" | "/privacy" | "/demo";
  isAuthenticated?: boolean;
}

export function PublicHeader({ activePath, isAuthenticated = false }: PublicHeaderProps) {
  const { dict } = useI18n();

  const navLinks = [
    { href: "/rescue", label: dict.nav.liveMap, icon: MapPin },
    { href: "/impact", label: dict.nav.liveImpact, icon: BarChart3 },
    { href: "/engineering", label: dict.nav.engineering, icon: Cpu },
  ] as const;

  return (
    <header className="w-full max-w-full border-b border-border bg-surface">
      <div className="mx-auto flex w-full min-w-0 max-w-7xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="flex min-w-0 items-center gap-4 lg:gap-6">
          <Link href="/" className="min-w-0">
            <PanganRescueLogo size="md" showTag tagLabel={dict.common.corridorTag} />
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label={dict.nav.publicNavAria}>
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-[36px] items-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-brand-mint text-brand font-semibold"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <LanguageToggle />

          {isAuthenticated ? (
            <Button asChild size="sm">
              <Link href="/dashboard">
                {dict.nav.console}
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm" className="px-2 sm:px-3">
                <Link href="/login">{dict.nav.signIn}</Link>
              </Button>
              <Button asChild size="sm" className="px-2.5 sm:px-3">
                <Link href="/register">
                  {dict.nav.joinDispatch}
                  <ArrowRight
                    className="hidden h-3.5 w-3.5 sm:inline-block"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Mobile & small-tablet secondary nav strip to prevent header crowding */}
      <nav
        className="flex items-center gap-1.5 border-t border-border/70 bg-canvas/60 px-3 py-1.5 md:hidden"
        aria-label={dict.nav.publicNavAria}
      >
        {navLinks.map((item) => {
          const Icon = item.icon;
          const isActive = activePath === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? "page" : undefined}
              className={cn(
                "inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                isActive
                  ? "bg-brand-mint text-brand font-semibold"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
