"use client";

import Link from "next/link";
import { WifiOff } from "lucide-react";
import { PanganRescueMark } from "@/components/features/brand/pangan-rescue-logo";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/i18n-provider";

export default function OfflinePage() {
  const { dict } = useI18n();

  return (
    <main className="flex min-h-screen w-full max-w-full items-center justify-center overflow-x-clip bg-canvas px-4 py-12">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <PanganRescueMark size="lg" className="mb-4" />
          <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-border bg-subtle text-ink-secondary">
            <WifiOff className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight text-ink-primary">
            {dict.offline.title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-secondary">
            {dict.offline.description}
          </p>
          <div className="mt-6 flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
            <Button asChild>
              <Link href="/dashboard">{dict.offline.retryDashboard}</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/">{dict.offline.returnHome}</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </main>
  );
}
