"use client";

import { Check, Copy, QrCode } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { interpolateMessage, useI18n } from "@/lib/i18n/i18n-provider";

interface HandoverQrCardProps {
  handoverCode: string;
  listingTitle: string;
  portions: number;
  recipientLabel?: string | null;
}

export function HandoverQrCard({
  handoverCode,
  listingTitle,
  portions,
  recipientLabel,
}: HandoverQrCardProps) {
  const { dict } = useI18n();
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(handoverCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API may be unavailable in restricted contexts.
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border bg-subtle p-4">
        <p className="text-sm font-semibold text-ink-primary">{listingTitle}</p>
        <p className="mt-1 font-mono text-xs text-ink-secondary">
          {portions} {dict.common.portionsUnit}
          {recipientLabel ? ` • ${recipientLabel}` : ""}
        </p>
      </div>

      <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-surface p-6">
        <QRCodeSVG
          value={`panganrescue:handover:${handoverCode}`}
          size={188}
          level="M"
          bgColor="#FFFFFF"
          fgColor="#111827"
        />
        <div className="mt-4 flex items-center gap-2">
          <QrCode className="h-4 w-4 text-brand" strokeWidth={1.75} aria-hidden="true" />
          <span className="font-mono text-lg font-bold tracking-wider text-ink-primary tabular-nums">
            {handoverCode}
          </span>
        </div>
        <p className="mt-1 text-center text-xs text-ink-secondary">{dict.qr.showToCourier}</p>
      </div>

      <Button type="button" variant="outline" className="w-full" onClick={handleCopy}>
        {copied ? (
          <>
            <Check className="h-4 w-4 text-status-ok" strokeWidth={1.75} aria-hidden="true" />
            {dict.qr.copiedCode}
          </>
        ) : (
          <>
            <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {interpolateMessage(dict.qr.copyCodeTemplate, { code: handoverCode })}
          </>
        )}
      </Button>
    </div>
  );
}
