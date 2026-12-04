import { computeRemainingMs } from "@/lib/domain/expiry";
import type { ClaimStatus, SafetyChecklist, StorageType, UserRole } from "@/types/database";

export type ClaimTransitionAction = "assign_courier" | "pickup" | "deliver" | "cancel";

export const ALLOWED_CLAIM_TRANSITIONS: Readonly<Record<ClaimStatus, readonly ClaimStatus[]>> = {
  claimed: ["en_route", "cancelled"],
  en_route: ["picked_up", "cancelled"],
  picked_up: ["delivered"],
  delivered: [],
  cancelled: [],
};

export const STORAGE_TEMPERATURE_GUIDANCE: Readonly<Record<StorageType, string>> = {
  ambient: "Ambient (18°C–25°C): dry, sealed, away from direct sunlight or heat.",
  chilled: "Chilled (0°C–5°C): cool to the touch, kept in insulated/chilled container.",
  frozen: "Frozen (<= -18°C): solidly frozen with no signs of partial thawing.",
};

export type MandatorySafetyField = "packaging_intact" | "no_spoilage_odor" | "temperature_verified";

const MANDATORY_SAFETY_FIELDS: readonly MandatorySafetyField[] = [
  "packaging_intact",
  "no_spoilage_odor",
  "temperature_verified",
];

const QR_HANDOVER_PREFIX = "PANGANRESCUE:HANDOVER:";

/**
 * Normalizes manual 6-char codes (`A1B2C3`), prefixed codes (`PR-A1B2C3`),
 * or QR payload URIs (`panganrescue:handover:PR-A1B2C3`) into canonical `PR-XXXXXX`.
 */
export function normalizeHandoverCode(input: string): string {
  let cleaned = input.trim().toUpperCase();
  if (cleaned.startsWith(QR_HANDOVER_PREFIX)) {
    cleaned = cleaned.slice(QR_HANDOVER_PREFIX.length).trim();
  }
  if (/^[A-Z0-9]{6}$/.test(cleaned)) {
    return `PR-${cleaned}`;
  }
  return cleaned;
}

export function verifyHandoverCode(input: string, expected: string): boolean {
  const normalizedInput = normalizeHandoverCode(input);
  const normalizedExpected = normalizeHandoverCode(expected);
  return normalizedInput.length >= 6 && normalizedInput === normalizedExpected;
}

export function validateSafetyChecklistComplete(checklist: Partial<SafetyChecklist>): {
  valid: boolean;
  missing: readonly MandatorySafetyField[];
} {
  const missing = MANDATORY_SAFETY_FIELDS.filter((field) => checklist[field] !== true);
  return {
    valid: missing.length === 0,
    missing,
  };
}

export type TransitionCheckResult =
  { allowed: true; nextStatus: ClaimStatus } | { allowed: false; reason: string };

export function canTransitionClaim(params: {
  currentStatus: ClaimStatus;
  action: ClaimTransitionAction;
  actorRole: UserRole;
  actorId: string;
  recipientId: string;
  courierId: string | null;
  donorId: string;
  listingSafeUntil: Date | string;
  now?: Date;
}): TransitionCheckResult {
  const {
    currentStatus,
    action,
    actorRole,
    actorId,
    recipientId,
    courierId,
    donorId,
    listingSafeUntil,
    now = new Date(),
  } = params;

  const isExpired = computeRemainingMs(listingSafeUntil, now) <= 0;

  switch (action) {
    case "assign_courier": {
      if (actorRole !== "courier" && actorRole !== "admin") {
        return { allowed: false, reason: "Only couriers or admins can accept a pickup." };
      }
      if (currentStatus !== "claimed" || courierId !== null) {
        return { allowed: false, reason: "Claim is not awaiting courier assignment." };
      }
      if (isExpired) {
        return { allowed: false, reason: "Listing has expired and is locked for food safety." };
      }
      return { allowed: true, nextStatus: "en_route" };
    }

    case "pickup": {
      if (actorRole !== "courier" && actorRole !== "admin") {
        return { allowed: false, reason: "Only couriers or admins can confirm pickup." };
      }
      if (actorRole !== "admin" && courierId !== actorId) {
        return { allowed: false, reason: "Only the assigned courier can confirm pickup." };
      }
      if (currentStatus !== "en_route") {
        return { allowed: false, reason: "Claim must be en_route before pickup confirmation." };
      }
      if (isExpired) {
        return { allowed: false, reason: "Listing has expired and is locked for food safety." };
      }
      return { allowed: true, nextStatus: "picked_up" };
    }

    case "deliver": {
      const isParticipant =
        actorRole === "admin" || actorId === courierId || actorId === recipientId;
      if (!isParticipant) {
        return {
          allowed: false,
          reason: "Only the assigned courier, recipient, or admin can confirm delivery.",
        };
      }
      if (currentStatus !== "picked_up") {
        return { allowed: false, reason: "Claim must be picked_up before delivery confirmation." };
      }
      return { allowed: true, nextStatus: "delivered" };
    }

    case "cancel": {
      const isParticipant =
        actorRole === "admin" ||
        actorId === recipientId ||
        actorId === courierId ||
        actorId === donorId;
      if (!isParticipant) {
        return { allowed: false, reason: "You are not authorized to cancel this claim." };
      }
      if (currentStatus !== "claimed" && currentStatus !== "en_route") {
        return { allowed: false, reason: "Only claimed or en_route claims can be cancelled." };
      }
      return { allowed: true, nextStatus: "cancelled" };
    }
  }
}
