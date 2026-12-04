import type { ListingStatus, VisualUrgency } from "@/types/database";

export const URGENT_WINDOW_MS = 2 * 60 * 60 * 1000; // 2 hours
export const VISUAL_OK_WINDOW_MS = 4 * 60 * 60 * 1000; // 4 hours

function toTimestampMs(input: Date | string): number {
  const ms = input instanceof Date ? input.getTime() : Date.parse(input);
  if (Number.isNaN(ms)) {
    throw new Error(`Invalid safe_until timestamp: ${String(input)}`);
  }
  return ms;
}

/**
 * Returns remaining milliseconds until `safeUntil` relative to `now` (may be negative).
 */
export function computeRemainingMs(safeUntil: Date | string, now: Date = new Date()): number {
  return toTimestampMs(safeUntil) - now.getTime();
}

/**
 * Server-enforced expiry state machine (ARCHITECTURE.md Section 4.5):
 * - `> 2h` remaining: `available`
 * - `<= 2h` remaining: `urgent`
 * - `<= 0` remaining: `expired` (hard-locked)
 * Terminal states (`delivered`, `cancelled`) remain immutable.
 */
export function resolveExpiryStatus(
  currentStatus: ListingStatus,
  safeUntil: Date | string,
  now: Date = new Date(),
): ListingStatus {
  if (currentStatus === "delivered" || currentStatus === "cancelled") {
    return currentStatus;
  }

  const remainingMs = computeRemainingMs(safeUntil, now);
  if (remainingMs <= 0) {
    return "expired";
  }

  if (currentStatus === "claimed" || currentStatus === "picked_up") {
    return currentStatus;
  }

  return remainingMs <= URGENT_WINDOW_MS ? "urgent" : "available";
}

/**
 * Maps remaining shelf-life to DESIGN_SYSTEM.md visual badge tokens:
 * - `> 4h`: `ok` (`--status-ok`)
 * - `2h–4h`: `urgent` (`--status-urgent`)
 * - `< 2h`: `critical` (`--status-critical`)
 * - `<= 0`: `expired` (`--status-expired`)
 */
export function resolveVisualUrgency(
  safeUntil: Date | string,
  now: Date = new Date(),
): VisualUrgency {
  const remainingMs = computeRemainingMs(safeUntil, now);
  if (remainingMs <= 0) {
    return "expired";
  }
  if (remainingMs < URGENT_WINDOW_MS) {
    return "critical";
  }
  if (remainingMs <= VISUAL_OK_WINDOW_MS) {
    return "urgent";
  }
  return "ok";
}

export function canClaimListing(
  status: ListingStatus,
  safeUntil: Date | string,
  now: Date = new Date(),
): boolean {
  const effectiveStatus = resolveExpiryStatus(status, safeUntil, now);
  return (
    (effectiveStatus === "available" || effectiveStatus === "urgent") &&
    computeRemainingMs(safeUntil, now) > 0
  );
}

export function canPickUpListing(
  status: ListingStatus,
  safeUntil: Date | string,
  now: Date = new Date(),
): boolean {
  if (status !== "claimed") {
    return false;
  }
  return computeRemainingMs(safeUntil, now) > 0;
}

/**
 * Formats remaining milliseconds into fixed-width `HH:MM:SS` for `JetBrains Mono` `tabular-nums`.
 */
export function formatCountdown(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return "00:00:00";
  }

  const totalSeconds = Math.floor(remainingMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}
