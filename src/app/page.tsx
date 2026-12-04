import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  ShieldCheck,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { LiveRescuePreview } from "@/components/features/landing/live-rescue-preview";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const TELEMETRY_SUMMARY = [
  { label: "Portions Rescued", value: "14,820", unit: "porsi" },
  { label: "Surplus Diverted", value: "5,928.4", unit: "kg" },
  { label: "Emissions Avoided", value: "14,821.0", unit: "kg CO2e" },
  { label: "Verified Field Nodes", value: "38", unit: "JKT · TNG · BDG" },
] as const;

const OPERATIONAL_WORKFLOW = [
  {
    role: "Donor Kitchens",
    detail:
      "Hotels, heritage bakeries, and supermarkets publish surplus with storage type and hard safe-until cutoff.",
    icon: UtensilsCrossed,
  },
  {
    role: "Street Outreach & Recipients",
    detail:
      "Verified orphanages, food banks, and night outreach teams atomically lock portions via PostgreSQL row locks.",
    icon: CheckCircle2,
  },
  {
    role: "Volunteer Couriers",
    detail:
      "Riders complete the mandatory Food Safety Checklist and verify pickup and dropoff using handover codes.",
    icon: Truck,
  },
  {
    role: "Enforced Expiry Lock",
    detail:
      "Listings <= 2h escalate to urgent priority; <= 0s hard-lock automatically to protect recipient food safety.",
    icon: Clock3,
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      {/* Operational Top Header */}
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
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

          <nav className="flex items-center gap-2" aria-label="Primary actions">
            <Button asChild variant="ghost" size="sm">
              <Link href="/login">Sign In</Link>
            </Button>
            <Button asChild size="sm">
              <Link href="/register">
                Join Dispatch
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {/* Editorial Hero + Live Impact Telemetry */}
        <section className="space-y-6">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div className="max-w-2xl space-y-3">
              <Badge variant="brand" className="gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Verified Civic-Tech Food Rescue Dispatch
              </Badge>
              <h1 className="text-3xl font-bold tracking-tight text-ink-primary sm:text-4xl">
                Redistribute safe surplus food before the clock hits zero.
              </h1>
              <p className="text-[15px] leading-relaxed text-ink-secondary">
                Real-time PostGIS radius dispatch connecting commercial kitchens in Jakarta,
                Tangerang, and Bandung with street-outreach teams, orphanages, food banks, and
                volunteer couriers.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/register">Register Organization or Courier</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/dashboard">Open Operations Console</Link>
              </Button>
            </div>
          </div>

          {/* Live Impact Telemetry Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TELEMETRY_SUMMARY.map((item) => (
              <Card key={item.label}>
                <CardContent className="p-4 sm:p-5">
                  <p className="text-xs font-medium text-ink-secondary">{item.label}</p>
                  <div className="mt-2 flex items-baseline gap-2">
                    <span className="font-mono text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
                      {item.value}
                    </span>
                    <span className="font-mono text-xs text-ink-secondary">{item.unit}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>

        {/* Interactive Split-Screen Rescue Map & Live Queue Preview */}
        <section aria-label="Interactive rescue dispatch preview">
          <LiveRescuePreview />
        </section>

        {/* Operational Chain of Custody */}
        <section
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          aria-label="Operational roles"
        >
          {OPERATIONAL_WORKFLOW.map((step) => {
            const Icon = step.icon;
            return (
              <Card key={step.role}>
                <CardContent className="p-5">
                  <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-border bg-subtle text-brand">
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </div>
                  <h2 className="text-sm font-semibold tracking-tight text-ink-primary">
                    {step.role}
                  </h2>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">{step.detail}</p>
                </CardContent>
              </Card>
            );
          })}
        </section>
      </main>
    </div>
  );
}
