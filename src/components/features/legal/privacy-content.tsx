"use client";

import { ArrowLeft, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n/i18n-provider";

export function PrivacyContent() {
  const { dict } = useI18n();

  return (
    <main className="mx-auto w-full min-w-0 max-w-4xl flex-1 space-y-6 px-4 py-8 sm:px-6 sm:py-10">
      <div className="space-y-3">
        <Badge variant="brand" className="gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>{dict.privacy.eyebrow}</span>
        </Badge>
        <h1 className="text-2xl font-bold tracking-tight text-ink-primary sm:text-3xl">
          {dict.privacy.title}
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary">
          {dict.privacy.subtitle}
        </p>
      </div>

      <div className="space-y-4">
        {dict.privacy.sections.map((section) => (
          <Card id={section.id} key={section.id} className="min-w-0 scroll-mt-6">
            <CardContent className="space-y-2 p-5">
              <h2 className="text-base font-semibold tracking-tight text-ink-primary">
                {section.title}
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary">{section.body}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div>
        <Button asChild variant="outline">
          <Link href="/">
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {dict.privacy.backHome}
          </Link>
        </Button>
      </div>
    </main>
  );
}
