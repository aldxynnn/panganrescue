"use client";

import { AlertTriangle, Bell, BellRing, MapPin, X } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useUrgentSurplusAlerts } from "@/hooks/use-urgent-surplus-alerts";
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  formatDistanceKm,
  type GeoCoordinate,
} from "@/lib/domain/matching";
import { formatAlertRemainingShort } from "@/lib/domain/urgent-alerts";
import { interpolateMessage, useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";

export interface UrgentSurplusAlertControlProps {
  center?: GeoCoordinate;
  radiusKm?: number;
  onSelectListingId?: (listingId: string) => void;
  rescueHref?: string;
  compact?: boolean;
  embedded?: boolean;
  className?: string;
}

export function UrgentSurplusAlertControl({
  center = {
    latitude: DEFAULT_SEARCH_COORDINATES.latitude,
    longitude: DEFAULT_SEARCH_COORDINATES.longitude,
  },
  radiusKm = DEFAULT_RADIUS_KM,
  onSelectListingId,
  rescueHref = "/dashboard/rescue",
  compact = false,
  embedded = false,
  className,
}: UrgentSurplusAlertControlProps) {
  const { locale, dict } = useI18n();
  const { enabled, permission, activeAlerts, toggleEnabled, dismissAlert } = useUrgentSurplusAlerts(
    {
      center,
      radiusKm,
    },
  );

  const hintText = !enabled
    ? dict.alerts.hintOff
    : permission === "granted"
      ? interpolateMessage(dict.alerts.hintBrowserActive, { radius: radiusKm })
      : dict.alerts.hintInAppFallback;

  return (
    <>
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 bg-subtle/60 px-4 py-3",
          embedded ? "border-b border-border" : "rounded-lg border border-border",
          enabled && "border-brand/35 bg-brand-mint/55",
          className,
        )}
      >
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {enabled ? (
            <BellRing
              className="mt-0.5 h-4 w-4 shrink-0 text-brand"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : (
            <Bell
              className="mt-0.5 h-4 w-4 shrink-0 text-ink-secondary"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0">
            <p className="text-xs font-semibold text-ink-primary">{dict.alerts.toggleLabel}</p>
            {!compact ? (
              <p className="mt-0.5 text-xs leading-relaxed text-ink-secondary">{hintText}</p>
            ) : null}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={dict.alerts.toggleLabel}
          data-testid="urgent-alerts-toggle"
          onClick={() => void toggleEnabled()}
          className={cn(
            "inline-flex min-h-[40px] shrink-0 items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
            enabled
              ? "border-brand bg-brand text-brand-foreground hover:bg-brand-hover"
              : "border-border bg-surface text-ink-secondary hover:border-brand/50 hover:text-ink-primary",
          )}
        >
          <span
            className={cn("h-2 w-2 rounded-full", enabled ? "bg-brand-mint" : "bg-status-expired")}
            aria-hidden="true"
          />
          <span>{enabled ? dict.alerts.toggleActive : dict.alerts.toggleInactive}</span>
        </button>
      </div>

      {/* Accessible In-App Toast Stack (fallback when browser notification permission is unavailable or alongside native alerts) */}
      {activeAlerts.length > 0 ? (
        <div
          aria-live="polite"
          aria-atomic="false"
          data-testid="urgent-alerts-toast-stack"
          className="fixed bottom-20 right-4 z-50 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2.5 lg:bottom-5"
        >
          {activeAlerts.map((alert) => (
            <div
              key={alert.id}
              role="status"
              data-testid="urgent-alert-toast"
              className="rounded-lg border border-status-critical/45 bg-surface p-3.5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider text-status-criticalInk">
                  <AlertTriangle
                    className="h-3.5 w-3.5 shrink-0 text-status-critical"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{dict.alerts.toastEyebrow}</span>
                </div>
                <button
                  type="button"
                  onClick={() => dismissAlert(alert.id)}
                  aria-label={dict.alerts.toastDismissAria}
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-secondary hover:bg-subtle hover:text-ink-primary"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </div>

              <p className="mt-1.5 text-sm font-semibold text-ink-primary">{alert.title}</p>

              <p className="mt-1 font-mono text-xs font-medium text-brand tabular-nums">
                {interpolateMessage(dict.alerts.toastDistanceTemplate, {
                  distance: formatDistanceKm(alert.distanceKm),
                  portions: alert.portions,
                  remaining: formatAlertRemainingShort(alert.remainingMs, locale),
                })}
              </p>

              {alert.pickupAddress ? (
                <p className="mt-1 flex items-center gap-1 text-xs text-ink-secondary">
                  <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                  <span className="truncate">{alert.pickupAddress}</span>
                </p>
              ) : null}

              <div className="mt-2.5 flex justify-end">
                {onSelectListingId ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      onSelectListingId(alert.id);
                      dismissAlert(alert.id);
                    }}
                  >
                    {dict.alerts.toastOpenAction}
                  </Button>
                ) : (
                  <Button asChild size="sm">
                    <Link href={rescueHref} onClick={() => dismissAlert(alert.id)}>
                      {dict.alerts.toastOpenAction}
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
