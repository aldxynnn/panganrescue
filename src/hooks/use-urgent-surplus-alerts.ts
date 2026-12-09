"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDistanceKm, type GeoCoordinate } from "@/lib/domain/matching";
import {
  evaluateUrgentSurplusAlert,
  formatAlertRemainingShort,
  URGENT_ALERT_STORAGE_KEY,
  type IncomingRealtimeListingPayload,
  type UrgentSurplusAlertItem,
} from "@/lib/domain/urgent-alerts";
import { isSupabaseConfigured } from "@/lib/env";
import { interpolateMessage, useI18n } from "@/lib/i18n/i18n-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export type BrowserNotificationPermission = NotificationPermission | "unsupported";

export const URGENT_ALERT_TEST_EVENT = "panganrescue:urgent-listing-insert";

export function useUrgentSurplusAlerts(params: { center: GeoCoordinate; radiusKm: number }) {
  const { center, radiusKm } = params;
  const { locale, dict } = useI18n();

  const [enabled, setEnabled] = useState(false);
  const [permission, setPermission] = useState<BrowserNotificationPermission>("default");
  const [activeAlerts, setActiveAlerts] = useState<UrgentSurplusAlertItem[]>([]);

  const seenIdsRef = useRef<Set<string>>(new Set());
  const centerRef = useRef(center);
  const radiusRef = useRef(radiusKm);
  const localeRef = useRef(locale);
  const dictRef = useRef(dict);

  useEffect(() => {
    centerRef.current = center;
  }, [center]);

  useEffect(() => {
    radiusRef.current = radiusKm;
  }, [radiusKm]);

  useEffect(() => {
    localeRef.current = locale;
    dictRef.current = dict;
  }, [locale, dict]);

  // Hydrate persisted opt-in and notification permission strictly after mount (zero SSR mismatch)
  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(URGENT_ALERT_STORAGE_KEY);
      if (stored === "true") {
        setEnabled(true);
      }
    } catch {
      // Ignore storage restrictions.
    }

    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(window.Notification.permission);
    } else {
      setPermission("unsupported");
    }
  }, []);

  const handleIncomingListing = useCallback((rawListing: IncomingRealtimeListingPayload) => {
    const evaluation = evaluateUrgentSurplusAlert({
      listing: rawListing,
      center: centerRef.current,
      radiusKm: radiusRef.current,
    });

    if (!evaluation.match) {
      return;
    }

    const { alert } = evaluation;
    if (seenIdsRef.current.has(alert.id)) {
      return;
    }
    seenIdsRef.current.add(alert.id);

    setActiveAlerts((prev) => [alert, ...prev.filter((item) => item.id !== alert.id)].slice(0, 3));

    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      window.Notification.permission === "granted"
    ) {
      try {
        const body = interpolateMessage(dictRef.current.alerts.toastDistanceTemplate, {
          distance: formatDistanceKm(alert.distanceKm),
          portions: alert.portions,
          remaining: formatAlertRemainingShort(alert.remainingMs, localeRef.current),
        });
        new window.Notification(`${dictRef.current.alerts.toastEyebrow}: ${alert.title}`, {
          body: alert.pickupAddress ? `${body} — ${alert.pickupAddress}` : body,
          tag: `pr-urgent-${alert.id}`,
        });
      } catch {
        // Fallback to in-app toast already queued above.
      }
    }
  }, []);

  // Subscribe to Supabase Realtime INSERT on surplus_listings when opted in
  useEffect(() => {
    if (!enabled) {
      return;
    }

    const onCustomEvent = (event: Event) => {
      const detail = (event as CustomEvent<IncomingRealtimeListingPayload>).detail;
      if (detail && typeof detail === "object") {
        handleIncomingListing(detail);
      }
    };

    window.addEventListener(URGENT_ALERT_TEST_EVENT, onCustomEvent);

    if (!isSupabaseConfigured()) {
      return () => {
        window.removeEventListener(URGENT_ALERT_TEST_EVENT, onCustomEvent);
      };
    }

    let supabase: ReturnType<typeof createBrowserSupabaseClient> | null = null;
    let channel: ReturnType<ReturnType<typeof createBrowserSupabaseClient>["channel"]> | null =
      null;

    try {
      supabase = createBrowserSupabaseClient();
      channel = supabase
        .channel("panganrescue-urgent-surplus-alerts")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "surplus_listings" },
          (payload) => {
            const record = payload.new as IncomingRealtimeListingPayload | undefined;
            if (record) {
              handleIncomingListing(record);
            }
          },
        )
        .subscribe();
    } catch {
      // Non-fatal: in-app listeners remain cleanly attached.
    }

    return () => {
      window.removeEventListener(URGENT_ALERT_TEST_EVENT, onCustomEvent);
      if (supabase && channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [enabled, handleIncomingListing]);

  const toggleEnabled = useCallback(async () => {
    const next = !enabled;
    setEnabled(next);
    try {
      window.localStorage.setItem(URGENT_ALERT_STORAGE_KEY, next ? "true" : "false");
    } catch {
      // Ignore storage errors.
    }

    if (next && typeof window !== "undefined" && "Notification" in window) {
      if (window.Notification.permission === "default") {
        try {
          const result = await window.Notification.requestPermission();
          setPermission(result);
        } catch {
          setPermission(window.Notification.permission);
        }
      } else {
        setPermission(window.Notification.permission);
      }
    }
  }, [enabled]);

  const dismissAlert = useCallback((id: string) => {
    setActiveAlerts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  return {
    enabled,
    permission,
    activeAlerts,
    toggleEnabled,
    dismissAlert,
  };
}
