"use client";

import {
  Activity,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import type { ProfileRow } from "@/types/database";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard?view=rescue", label: "Live Rescue", icon: MapPin },
  { href: "/dashboard?view=claims", label: "Claims", icon: ClipboardCheck },
  { href: "/dashboard?view=impact", label: "Impact", icon: Activity },
] as const;

interface DashboardShellProps {
  profile: ProfileRow | null;
  email: string | null;
  children: ReactNode;
}

export function DashboardShell({ profile, email, children }: DashboardShellProps) {
  const pathname = usePathname();
  const router = useRouter();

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
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-brand font-mono text-xs font-bold text-white">
            PR
          </span>
          <span className="text-sm font-bold tracking-tight text-ink-primary">PanganRescue</span>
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
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.href === "/dashboard" && pathname === "/dashboard";
            return (
              <Link
                key={item.label}
                href={item.href}
                className={cn(
                  "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                  active
                    ? "bg-brand text-white"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                )}
              >
                <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
            <span>Operational Console — Strict RLS & Expiry Enforcement Active</span>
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
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-border bg-surface lg:hidden"
        aria-label="Mobile dashboard navigation"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.href === "/dashboard" && pathname === "/dashboard";
          return (
            <Link
              key={item.label}
              href={item.href}
              className={cn(
                "flex min-h-[52px] flex-col items-center justify-center gap-1 px-2 text-[11px] font-medium",
                active ? "text-brand" : "text-ink-secondary",
              )}
            >
              <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
