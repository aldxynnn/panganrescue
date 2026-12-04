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
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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

function getNavItemsForRole(role: UserRole | undefined): {
  sidebar: NavItem[];
  mobile: NavItem[];
} {
  switch (role) {
    case "donor": {
      const items: NavItem[] = [
        {
          href: "/dashboard",
          label: "Overview",
          mobileLabel: "Overview",
          icon: LayoutDashboard,
          exact: true,
        },
        {
          href: "/dashboard/listings",
          label: "My Listings",
          mobileLabel: "Listings",
          icon: Package,
          exact: true,
        },
        {
          href: "/dashboard/listings/new",
          label: "Post Surplus",
          mobileLabel: "Post",
          icon: PlusCircle,
          exact: true,
        },
        { href: "/dashboard/rescue", label: "Live Feed", mobileLabel: "Feed", icon: MapPin },
      ];
      return { sidebar: items, mobile: items };
    }
    case "courier": {
      const items: NavItem[] = [
        {
          href: "/dashboard",
          label: "Overview",
          mobileLabel: "Overview",
          icon: LayoutDashboard,
          exact: true,
        },
        { href: "/dashboard/deliveries", label: "Deliveries", mobileLabel: "Deliver", icon: Truck },
        { href: "/dashboard/rescue", label: "Live Feed", mobileLabel: "Feed", icon: MapPin },
        { href: "/dashboard/claims", label: "Claims", mobileLabel: "Claims", icon: ClipboardCheck },
      ];
      return { sidebar: items, mobile: items };
    }
    case "admin": {
      const sidebar: NavItem[] = [
        {
          href: "/dashboard",
          label: "Overview",
          mobileLabel: "Overview",
          icon: LayoutDashboard,
          exact: true,
        },
        { href: "/dashboard/rescue", label: "Live Rescue", mobileLabel: "Rescue", icon: MapPin },
        { href: "/dashboard/listings", label: "Listings", mobileLabel: "Listings", icon: Package },
        { href: "/dashboard/claims", label: "Claims", mobileLabel: "Claims", icon: ClipboardCheck },
        { href: "/dashboard/deliveries", label: "Deliveries", mobileLabel: "Deliver", icon: Truck },
        {
          href: "/dashboard/admin",
          label: "Verification",
          mobileLabel: "Verify",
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
          label: "Overview",
          mobileLabel: "Overview",
          icon: LayoutDashboard,
          exact: true,
        },
        { href: "/dashboard/rescue", label: "Live Rescue", mobileLabel: "Rescue", icon: MapPin },
        {
          href: "/dashboard/claims",
          label: "My Claims",
          mobileLabel: "Claims",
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
  profile: ProfileRow | null;
  email: string | null;
  children: ReactNode;
}

export function DashboardShell({ profile, email, children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { sidebar, mobile } = getNavItemsForRole(profile?.role);

  async function handleSignOut() {
    const supabase = createBrowserSupabaseClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-canvas text-ink-primary lg:flex">
      {/* Desktop Slim Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-[240px] lg:shrink-0 lg:flex-col lg:border-r lg:border-border lg:bg-surface">
        <div className="flex h-16 items-center gap-2.5 border-b border-border px-5">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand font-mono text-xs font-bold text-white">
              PR
            </span>
            <span className="text-sm font-bold tracking-tight text-ink-primary">PanganRescue</span>
          </Link>
        </div>

        <div className="border-b border-border p-4">
          <p className="truncate text-sm font-semibold text-ink-primary">
            {profile?.organization_name ?? profile?.full_name ?? email ?? "Coordinator"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge variant="brand" className="font-mono uppercase">
              {profile?.role ?? "recipient"}
            </Badge>
            <Badge variant={profile?.verified ? "ok" : "urgent"} className="font-mono text-[10px]">
              {profile?.verified ? "VERIFIED" : "PENDING"}
            </Badge>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3" aria-label="Dashboard navigation">
          {sidebar.map((item) => {
            const Icon = item.icon;
            const active = isRouteActive(pathname, item);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <Button
            type="button"
            variant="ghost"
            className="w-full justify-start text-ink-secondary"
            onClick={handleSignOut}
          >
            <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Sign Out
          </Button>
        </div>
      </aside>

      {/* Main Operational Canvas */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 lg:pb-0">
        <header className="flex h-16 items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
          <div className="flex items-center gap-2 lg:hidden">
            <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand font-mono text-xs font-bold text-white">
              PR
            </span>
            <span className="text-sm font-bold tracking-tight">PanganRescue</span>
          </div>
          <div className="hidden items-center gap-2 text-xs text-ink-secondary lg:flex">
            <ShieldCheck className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
            <span>Operational Console — Strict RLS &amp; Expiry Enforcement Active</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden font-mono text-xs text-ink-secondary sm:inline-block">
              {email ?? "authenticated"}
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="lg:hidden"
              aria-label="Sign out"
              onClick={handleSignOut}
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">{children}</main>
      </div>

      {/* Mobile Fixed Bottom Navigation (Max 4 items, >=44px touch targets) */}
      <nav
        className={cn(
          "fixed inset-x-0 bottom-0 z-30 grid border-t border-border bg-surface lg:hidden",
          mobile.length === 3 ? "grid-cols-3" : "grid-cols-4",
        )}
        aria-label="Mobile dashboard navigation"
      >
        {mobile.map((item) => {
          const Icon = item.icon;
          const active = isRouteActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex min-h-[52px] flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium",
                active ? "text-brand" : "text-ink-secondary",
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{item.mobileLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
