import { ArrowRight, BarChart3, MapPin } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface PublicHeaderProps {
  activePath: "/" | "/rescue" | "/impact";
  isAuthenticated?: boolean;
}

const NAV_LINKS = [
  { href: "/rescue", label: "Live Map", icon: MapPin },
  { href: "/impact", label: "Live Impact", icon: BarChart3 },
] as const;

export function PublicHeader({ activePath, isAuthenticated = false }: PublicHeaderProps) {
  return (
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand font-mono text-sm font-bold text-white">
              PR
            </span>
            <div>
              <span className="text-base font-bold tracking-tight text-ink-primary">
                PanganRescue
              </span>
              <span className="ml-2 hidden rounded border border-border bg-subtle px-1.5 py-0.5 font-mono text-[10px] font-medium text-ink-secondary sm:inline-block">
                ID-CORRIDOR
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 sm:flex" aria-label="Public navigation">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-brand-mint text-brand font-semibold"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 sm:hidden">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const isActive = activePath === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    "inline-flex min-h-[44px] items-center gap-1 rounded-md px-2.5 text-xs font-medium",
                    isActive
                      ? "bg-brand-mint text-brand font-semibold"
                      : "text-ink-secondary hover:bg-subtle",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  {item.label}
                </Link>
              );
            })}
          </div>

          {isAuthenticated ? (
            <Button asChild size="sm">
              <Link href="/dashboard">
                Console
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" size="sm">
                <Link href="/login">Sign In</Link>
              </Button>
              <Button asChild size="sm">
                <Link href="/register">
                  Join Dispatch
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
