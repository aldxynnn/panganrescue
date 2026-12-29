"use client";

import {
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  MapPin,
  Package,
  PlusCircle,
  ShieldCheck,
  Truck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { PanganRescueLogo, PanganRescueMark } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { ThemeToggle } from "@/components/features/layout/theme-toggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n/i18n-provider";
import type { Dictionary } from "@/lib/i18n/types";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ProfileRow, UserRole } from "@/types/database";

interface NavItem {
  href: string;
  label: string;
  mobileLabel: string;
  icon: LucideIcon;
  exact?: boolean;
}

function getNavItemsForRole(
  role: UserRole | undefined,
  dict: Dictionary,
): {
  sidebar: NavItem[];
  mobile: NavItem[];
} {
  switch (role) {
    case "donor": {
      const items: NavItem[] = [
        {
          href: "/dashboard",
          label: dict.nav.overview,
          mobileLabel: dict.nav.overviewMobile,
          icon: LayoutDashboard,
          exact: true,
        },
        {
          href: "/dashboard/listings",
          label: dict.nav.myListings,
          mobileLabel: dict.nav.listingsMobile,
          icon: Package,
          exact: true,
        },
        {
          href: "/dashboard/listings/new",
          label: dict.nav.postSurplus,
          mobileLabel: dict.nav.postMobile,
          icon: PlusCircle,
          exact: true,
        },
        {
          href: "/dashboard/rescue",
          label: dict.nav.liveFeed,
          mobileLabel: dict.nav.feedMobile,
          icon: MapPin,
        },
      ];
      return { sidebar: items, mobile: items };
    }
    case "courier": {
      const items: NavItem[] = [
        {
          href: "/dashboard",
          label: dict.nav.overview,
          mobileLabel: dict.nav.overviewMobile,
          icon: LayoutDashboard,
          exact: true,
        },
        {
          href: "/dashboard/deliveries",
          label: dict.nav.deliveries,
          mobileLabel: dict.nav.deliverMobile,
          icon: Truck,
        },
        {
          href: "/dashboard/rescue",
          label: dict.nav.liveFeed,
          mobileLabel: dict.nav.feedMobile,
          icon: MapPin,
        },
        {
          href: "/dashboard/claims",
          label: dict.nav.claims,
          mobileLabel: dict.nav.claimsMobile,
          icon: ClipboardCheck,
        },
      ];
      return { sidebar: items, mobile: items };
    }
    case "admin": {
      const sidebar: NavItem[] = [
        {
          href: "/dashboard",
          label: dict.nav.overview,
          mobileLabel: dict.nav.overviewMobile,
          icon: LayoutDashboard,
          exact: true,
        },
        {
          href: "/dashboard/rescue",
          label: dict.nav.liveRescue,
          mobileLabel: dict.nav.rescueMobile,
          icon: MapPin,
        },
        {
          href: "/dashboard/listings",
          label: dict.nav.listingsAdmin,
          mobileLabel: dict.nav.listingsMobile,
          icon: Package,
        },
        {
          href: "/dashboard/claims",
          label: dict.nav.claims,
          mobileLabel: dict.nav.claimsMobile,
          icon: ClipboardCheck,
        },
        {
          href: "/dashboard/deliveries",
          label: dict.nav.deliveries,
          mobileLabel: dict.nav.deliverMobile,
          icon: Truck,
        },
        {
          href: "/dashboard/admin",
          label: dict.nav.verification,
          mobileLabel: dict.nav.verifyMobile,
          icon: ShieldCheck,
        },
      ];
      const mobile: NavItem[] = [sidebar[0]!, sidebar[1]!, sidebar[4]!, sidebar[5]!];
      return { sidebar, mobile };
    }
    case "recipient":
    default: {
      const items: NavItem[] = [
        {
          href: "/dashboard",
          label: dict.nav.overview,
          mobileLabel: dict.nav.overviewMobile,
          icon: LayoutDashboard,
          exact: true,
        },
        {
          href: "/dashboard/rescue",
          label: dict.nav.liveRescue,
          mobileLabel: dict.nav.rescueMobile,
          icon: MapPin,
        },
        {
          href: "/dashboard/claims",
          label: dict.nav.myClaims,
          mobileLabel: dict.nav.claimsMobile,
          icon: ClipboardCheck,
        },
      ];
      return { sidebar: items, mobile: items };
    }
  }
}

function isRouteActive(pathname: string, item: NavItem): boolean {
  if (item.exact) {
    return pathname === item.href;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

interface DashboardShellProps {
  userId: string;
  profile: ProfileRow | null;
  email: string | null;
  children: ReactNode;
}

export function DashboardShell({ userId, profile, email, children }: DashboardShellProps) {
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [signOutState, setSignOutState] = useState<"idle" | "pending" | "error">("idle");
  const { dict, locale } = useI18n();
  const role: UserRole = profile?.role ?? "recipient";
  const { sidebar, mobile } = getNavItemsForRole(profile?.role, dict);

  useEffect(() => {
    // Dashboard queries and Next's route cache must not survive a change of account.
    const {
      data: { subscription },
    } = createBrowserSupabaseClient().auth.onAuthStateChange((event, session) => {
      if (
        event === "SIGNED_OUT" ||
        (event === "SIGNED_IN" && session && session.user.id !== userId)
      ) {
        queryClient.clear();
        window.location.replace(event === "SIGNED_OUT" ? "/login" : "/dashboard");
      }
    });
    const recheckSession = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", recheckSession);
    return () => {
      subscription.unsubscribe();
      window.removeEventListener("pageshow", recheckSession);
    };
  }, [queryClient, userId]);

  async function handleSignOut() {
    setSignOutState("pending");
    try {
      const { error } = await createBrowserSupabaseClient().auth.signOut();
      if (error) setSignOutState("error");
    } catch {
      setSignOutState("error");
    }
  }

  return (
    <div className="pr-shell min-h-svh w-full max-w-full overflow-x-clip bg-canvas text-ink-primary lg:flex">
      {/* Desktop Slim Sidebar (240px) */}
      <aside className="pr-sidebar pr-inverse hidden lg:flex lg:w-[240px] lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-surface">
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
          <Link href="/" className="min-w-0">
            <PanganRescueLogo size="sm" />
          </Link>
        </div>

        <div className="border-b border-border p-4">
          <p className="truncate text-sm font-semibold text-ink-primary">
            {profile?.organization_name ??
              profile?.full_name ??
              email ??
              dict.nav.coordinatorFallback}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant="brand" className="font-mono uppercase tracking-wider">
              {dict.common.roles[role]}
            </Badge>
            <Badge
              variant={profile?.verified ? "ok" : "urgent"}
              className="font-mono uppercase tracking-wider"
            >
              {profile?.verified ? dict.common.verified : dict.common.pending}
            </Badge>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label={dict.nav.dashboardNavAria}>
          {sidebar.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item);
            return (
              <Link
                aria-current={active ? "page" : undefined}
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-brand text-brand-foreground"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <Button
            type="button"
            variant="ghost"
            className="w-full justify-start text-ink-secondary"
            disabled={signOutState === "pending"}
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {dict.nav.signOut}
          </Button>
        </div>
      </aside>

      {/* Main Operational Canvas */}
      <div className="flex min-w-0 max-w-full flex-1 flex-col pb-20 lg:pb-0">
        <header className="flex h-16 min-w-0 items-center justify-between gap-2 border-b border-border bg-surface px-3 sm:px-6">
          <Link
            href="/"
            aria-label="PanganRescue"
            className="flex min-w-0 items-center gap-2 lg:hidden"
          >
            <PanganRescueMark size="sm" />
            <span className="truncate text-sm font-bold tracking-tight text-ink-primary">
              PanganRescue
            </span>
          </Link>
          <div className="hidden min-w-0 items-center gap-2 text-xs text-ink-secondary lg:flex">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-brand"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span className="truncate">
              {dict.common.roles[role]} /{" "}
              {sidebar.find((item) => isRouteActive(pathname, item))?.label}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {role === "admin" && (
              <details
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
                }}
                className="lg:hidden"
              >
                <summary className="cursor-pointer list-none p-2 text-sm font-bold">
                  {locale === "id" ? "Menu" : "More"}
                </summary>
                <nav className="absolute z-40 top-14 right-4 bg-surface border border-border shadow-md rounded-lg p-3">
                  {sidebar.map((item) => (
                    <Link
                      key={item.href}
                      className="flex items-center gap-2 text-sm py-3 px-2"
                      href={item.href}
                      onClick={(e) => {
                        e.currentTarget.closest("details")?.removeAttribute("open");
                      }}
                    >
                      <item.icon size={16} />
                      {item.label}
                    </Link>
                  ))}
                </nav>
              </details>
            )}
            <ThemeToggle />
            <LanguageToggle />
            <span className="hidden max-w-[180px] truncate font-mono text-xs text-ink-secondary md:inline-block">
              {email ?? "authenticated"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label={dict.nav.signOut}
              disabled={signOutState === "pending"}
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </header>
        {signOutState === "error" && (
          <p
            className="bg-status-criticalTint text-status-criticalInk p-3 text-center text-sm"
            role="alert"
          >
            {locale === "id"
              ? "Belum berhasil keluar. Periksa koneksi dan coba lagi."
              : "Could not sign out. Check your connection and try again."}
          </p>
        )}

        <main className="pr-work mx-auto w-full min-w-0 max-w-6xl flex-1 overflow-x-clip p-4 sm:p-6">
          {children}
        </main>
      </div>

      {/* Mobile Fixed Bottom Navigation (Max 4 items, >=44px touch targets) */}
      <nav
        className={cn(
          "pr-bottom fixed inset-x-0 bottom-0 z-30 grid w-full max-w-full border-t border-border bg-surface lg:hidden",
          mobile.length === 3 ? "grid-cols-3" : "grid-cols-4",
        )}
        aria-label={dict.nav.mobileNavAria}
      >
        {mobile.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item);
          return (
            <Link
              aria-current={active ? "page" : undefined}
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-1 px-1.5 text-xs font-medium",
                active ? "text-brand" : "text-ink-secondary",
              )}
            >
              <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="max-w-full truncate">{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
