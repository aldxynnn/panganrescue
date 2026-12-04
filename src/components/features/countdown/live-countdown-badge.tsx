"use client";

import { Clock, Lock } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { computeRemainingMs, formatCountdown, resolveVisualUrgency } from "@/lib/domain/expiry";
import { cn } from "@/lib/utils";
import type { VisualUrgency } from "@/types/database";

const TIER_LABELS: Readonly<Record<VisualUrgency, string>> = {
  ok: "FRESH",
  urgent: "URGENT",
  critical: "CRITICAL",
  expired: "EXPIRED",
};

interface LiveCountdownBadgeProps {
  safeUntil: string;
  initialNowIso?: string;
  onExpire?: () => void;
  showTierLabel?: boolean;
  size?: "sm" | "md";
  className?: string;
}

export function LiveCountdownBadge({
  safeUntil,
  initialNowIso,
  onExpire,
  showTierLabel = true,
  size = "sm",
  className,
}: LiveCountdownBadgeProps) {
  const [nowMs, setNowMs] = useState<number>(() =>
    initialNowIso ? Date.parse(initialNowIso) : Date.now(),
  );
  const onExpireRef = useRef(onExpire);
  const expiredNotifiedRef = useRef(false);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    expiredNotifiedRef.current = false;
    const syncTick = () => {
      const currentNow = Date.now();
      setNowMs(currentNow);
      const remaining = computeRemainingMs(safeUntil, new Date(currentNow));
      if (remaining <= 0 && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        onExpireRef.current?.();
      }
    };

    syncTick();
    const intervalId = window.setInterval(syncTick, 1000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [safeUntil]);

  const nowDate = new Date(nowMs);
  const remainingMs = computeRemainingMs(safeUntil, nowDate);
  const urgency = resolveVisualUrgency(safeUntil, nowDate);
  const formatted = formatCountdown(remainingMs);
  const isExpired = urgency === "expired";

  return (
    <Badge
      variant={urgency}
      className={cn(
        "font-mono tabular-nums",
        size === "md" ? "px-3 py-1 text-xs" : "px-2.5 py-0.5 text-[11px]",
        className,
      )}
      aria-live={urgency === "critical" ? "polite" : "off"}
    >
      {isExpired ? (
        <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      ) : (
        <Clock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      )}
      {showTierLabel ? <span>{TIER_LABELS[urgency]}</span> : null}
      <span suppressHydrationWarning className="font-semibold">
        {formatted}
      </span>
    </Badge>
  );
}
