"use client";

import { motion } from "framer-motion";
import { Clock, MapPin, Package, ShieldCheck, Thermometer } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCountdown, resolveExpiryStatus, resolveVisualUrgency } from "@/lib/domain/expiry";
import { cn } from "@/lib/utils";
import type { StorageType, VisualUrgency } from "@/types/database";

type CorridorCity = "all" | "Jakarta" | "Tangerang" | "Bandung";

interface PreviewRescueNode {
  id: string;
  city: Exclude<CorridorCity, "all">;
  donorName: string;
  title: string;
  storageType: StorageType;
  portions: number;
  weightKg: number;
  minutesRemaining: number;
  latitude: number;
  longitude: number;
  mapX: number;
  mapY: number;
  address: string;
  recipientTarget: string;
}

const PREVIEW_NODES: readonly PreviewRescueNode[] = [
  {
    id: "pr-jkt-01",
    city: "Jakarta",
    donorName: "Hotel Aryaduta Menteng",
    title: "Nasi Box Banquet & Ayam Panggang",
    storageType: "chilled",
    portions: 85,
    weightKg: 34.0,
    minutesRemaining: 50,
    latitude: -6.1823,
    longitude: 106.8342,
    mapX: 46,
    mapY: 38,
    address: "Menteng, Jakarta Pusat",
    recipientTarget: "Komunitas Nasi Malam Dukuh Atas",
  },
  {
    id: "pr-bdg-02",
    city: "Bandung",
    donorName: "Toko Roti Heritage Braga",
    title: "Roti Tawar Gandum & Croissant Sore",
    storageType: "ambient",
    portions: 64,
    weightKg: 19.2,
    minutesRemaining: 105,
    latitude: -6.9178,
    longitude: 107.6094,
    mapX: 76,
    mapY: 70,
    address: "Jl. Braga No. 57, Kota Bandung",
    recipientTarget: "Relawan Jalanan Braga-Alun-Alun",
  },
  {
    id: "pr-tng-03",
    city: "Tangerang",
    donorName: "Pasar Segar BSD City",
    title: "Paket Sayur Segar & Buah Potong",
    storageType: "chilled",
    portions: 120,
    weightKg: 48.0,
    minutesRemaining: 210,
    latitude: -6.3016,
    longitude: 106.6524,
    mapX: 22,
    mapY: 54,
    address: "BSD City, Tangerang Selatan",
    recipientTarget: "Bank Pangan Cisadane",
  },
  {
    id: "pr-jkt-04",
    city: "Jakarta",
    donorName: "Dapur Nusantara Senopati",
    title: "Rendang Sapi Beku & Lauk Siap Saji",
    storageType: "frozen",
    portions: 70,
    weightKg: 28.0,
    minutesRemaining: 315,
    latitude: -6.2325,
    longitude: 106.8109,
    mapX: 40,
    mapY: 48,
    address: "Kebayoran Baru, Jakarta Selatan",
    recipientTarget: "Posko Relawan Sudirman",
  },
];

const URGENCY_LABEL: Record<VisualUrgency, string> = {
  ok: "FRESH >4H",
  urgent: "URGENT 2-4H",
  critical: "CRITICAL <2H",
  expired: "LOCKED",
};

const STORAGE_LABEL: Record<StorageType, string> = {
  ambient: "Ambient",
  chilled: "Chilled 4C",
  frozen: "Frozen -18C",
};

export function LiveRescuePreview() {
  const [cityFilter, setCityFilter] = useState<CorridorCity>("all");
  const [selectedId, setSelectedId] = useState<string>(PREVIEW_NODES[0]?.id ?? "");
  const [mountTimeMs] = useState<number>(() => Date.now());
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const filteredNodes = useMemo(() => {
    if (cityFilter === "all") {
      return PREVIEW_NODES;
    }
    return PREVIEW_NODES.filter((node) => node.city === cityFilter);
  }, [cityFilter]);

  const activeNode =
    filteredNodes.find((node) => node.id === selectedId) ?? filteredNodes[0] ?? PREVIEW_NODES[0];

  return (
    <div className="grid gap-4 lg:grid-cols-12">
      {/* 60% Desktop Width: Spatial Corridor Dispatch Map Preview */}
      <Card className="lg:col-span-7 overflow-hidden">
        <CardHeader className="border-b border-border bg-surface pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                PostGIS Corridor Dispatch Preview
              </p>
              <CardTitle className="mt-1 text-lg">Jabodetabek & Bandung Rescue Grid</CardTitle>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter corridor city">
              {(["all", "Jakarta", "Tangerang", "Bandung"] as const).map((city) => (
                <button
                  key={city}
                  type="button"
                  onClick={() => setCityFilter(city)}
                  className={cn(
                    "min-h-[36px] rounded-md border px-3 text-xs font-semibold transition-colors",
                    cityFilter === city
                      ? "border-brand bg-brand text-white"
                      : "border-border bg-surface text-ink-secondary hover:bg-subtle hover:text-ink-primary",
                  )}
                >
                  {city === "all" ? "All Corridors" : city}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="relative h-[320px] w-full overflow-hidden bg-subtle sm:h-[360px]">
            {/* Crisp Cartographic Coordinate Grid */}
            <svg
              className="h-full w-full"
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <pattern id="rescueGrid" width="10" height="10" patternUnits="userSpaceOnUse">
                  <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#E5E7EB" strokeWidth="0.35" />
                </pattern>
              </defs>
              <rect width="100" height="100" fill="#F3F4F0" />
              <rect width="100" height="100" fill="url(#rescueGrid)" />
              <path
                d="M 22 54 Q 34 45 46 38 T 76 70"
                fill="none"
                stroke="#0F5132"
                strokeOpacity="0.28"
                strokeWidth="0.6"
                strokeDasharray="1.5 1.5"
              />
            </svg>

            {/* Plotted Surplus Nodes */}
            {filteredNodes.map((node) => {
              const safeUntil = new Date(mountTimeMs + node.minutesRemaining * 60_000);
              const urgency = resolveVisualUrgency(safeUntil, new Date(nowMs));
              const isSelected = activeNode?.id === node.id;

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  style={{ left: `${node.mapX}%`, top: `${node.mapY}%` }}
                  aria-label={`Select ${node.donorName} rescue node in ${node.city}`}
                  className={cn(
                    "absolute -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition-colors min-h-[36px]",
                    isSelected
                      ? "z-20 border-brand bg-brand text-white"
                      : "z-10 border-border bg-surface text-ink-primary hover:border-brand",
                  )}
                >
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full",
                      urgency === "critical" && "bg-status-critical",
                      urgency === "urgent" && "bg-status-urgent",
                      urgency === "ok" && "bg-status-ok",
                      urgency === "expired" && "bg-status-expired",
                      isSelected && "ring-2 ring-white",
                    )}
                  />
                  <span className="font-mono text-[11px]">{node.portions}p</span>
                </button>
              );
            })}

            {/* Bottom Selected Node Telemetry Bar */}
            {activeNode ? (
              <motion.div
                key={activeNode.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="absolute inset-x-3 bottom-3 rounded-lg border border-border bg-surface p-3.5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-brand">
                        {activeNode.city}
                      </span>
                      <span className="font-mono text-[11px] text-ink-secondary">
                        {activeNode.latitude.toFixed(4)}, {activeNode.longitude.toFixed(4)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm font-semibold text-ink-primary">
                      {activeNode.donorName} — {activeNode.title}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      Target dispatch: {activeNode.recipientTarget}
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <Link href="/register">Claim Access</Link>
                  </Button>
                </div>
              </motion.div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      {/* 40% Desktop Width: Scrollable Live Rescue Feed */}
      <Card className="lg:col-span-5 flex flex-col">
        <CardHeader className="border-b border-border pb-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-secondary">
                Expiry State Machine Feed
              </p>
              <CardTitle className="mt-1 text-lg">Live Safe-Window Queue</CardTitle>
            </div>
            <Badge variant="brand" className="font-mono">
              {filteredNodes.length} ACTIVE
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="flex-1 divide-y divide-border p-0">
          {filteredNodes.map((node) => {
            const safeUntil = new Date(mountTimeMs + node.minutesRemaining * 60_000);
            const now = new Date(nowMs);
            const remainingMs = safeUntil.getTime() - now.getTime();
            const visual = resolveVisualUrgency(safeUntil, now);
            const serverStatus = resolveExpiryStatus("available", safeUntil, now);
            const isSelected = activeNode?.id === node.id;

            return (
              <button
                key={node.id}
                type="button"
                onClick={() => setSelectedId(node.id)}
                className={cn(
                  "w-full p-4 text-left transition-colors hover:bg-subtle/70",
                  isSelected && "bg-brand-mint/45",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink-primary">{node.title}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-secondary">
                      <MapPin
                        className="h-3.5 w-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span className="truncate">{node.address}</span>
                    </p>
                  </div>
                  <Badge variant={visual} className="shrink-0 font-mono text-[11px]">
                    {URGENCY_LABEL[visual]}
                  </Badge>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                  <div className="flex items-center gap-3 font-mono">
                    <span className="inline-flex items-center gap-1 text-ink-primary font-medium">
                      <Package
                        className="h-3.5 w-3.5 text-ink-secondary"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      {node.portions} porsi ({node.weightKg.toFixed(1)} kg)
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Thermometer className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                      {STORAGE_LABEL[node.storageType]}
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono font-semibold text-ink-primary">
                    <Clock
                      className="h-3.5 w-3.5 text-ink-secondary"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {formatCountdown(remainingMs)}
                  </span>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-ink-secondary">
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck
                      className="h-3.5 w-3.5 text-brand"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    {node.donorName}
                  </span>
                  <span className="font-mono uppercase">DB:{serverStatus}</span>
                </div>
              </button>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
