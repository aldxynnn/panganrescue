"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { isSupabaseConfigured } from "@/lib/env";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";

export type RealtimeConnectionStatus = "demo" | "connecting" | "subscribed" | "disconnected";

/**
 * Subscribes to Supabase Realtime postgres_changes on `surplus_listings` and `claims`
 * and triggers debounced TanStack Query invalidation for live feeds, claims, and impact KPIs.
 */
export function useRealtimeListings(): { status: RealtimeConnectionStatus } {
  const queryClient = useQueryClient();
  const configured = isSupabaseConfigured();
  const [status, setStatus] = useState<RealtimeConnectionStatus>(() =>
    configured ? "connecting" : "demo",
  );
  const invalidateTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!configured) {
      setStatus("demo");
      return;
    }

    let isMounted = true;
    const supabase = createBrowserSupabaseClient();

    const scheduleInvalidation = () => {
      if (invalidateTimerRef.current !== null) {
        window.clearTimeout(invalidateTimerRef.current);
      }
      invalidateTimerRef.current = window.setTimeout(() => {
        void Promise.all([
          queryClient.invalidateQueries({ queryKey: ["listings"] }),
          queryClient.invalidateQueries({ queryKey: ["claims"] }),
          queryClient.invalidateQueries({ queryKey: ["impact"] }),
        ]);
      }, 250);
    };

    const channel = supabase
      .channel("panganrescue-live-dispatch")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "surplus_listings" },
        scheduleInvalidation,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "claims" },
        scheduleInvalidation,
      )
      .subscribe((channelStatus) => {
        if (!isMounted) return;
        if (channelStatus === "SUBSCRIBED") {
          setStatus("subscribed");
        } else if (
          channelStatus === "CHANNEL_ERROR" ||
          channelStatus === "TIMED_OUT" ||
          channelStatus === "CLOSED"
        ) {
          setStatus("disconnected");
        } else {
          setStatus("connecting");
        }
      });

    return () => {
      isMounted = false;
      if (invalidateTimerRef.current !== null) {
        window.clearTimeout(invalidateTimerRef.current);
        invalidateTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [configured, queryClient]);

  return { status };
}
