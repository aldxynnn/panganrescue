import { describe, expect, it } from "vitest";
import {
  canTransitionClaim,
  normalizeHandoverCode,
  validateSafetyChecklistComplete,
  verifyHandoverCode,
} from "@/lib/domain/handover";
import { claimTransitionSchema, mandatorySafetyChecklistSchema } from "@/lib/validators/claim";

const DONOR_ID = "11111111-1111-4111-8111-111111111101";
const RECIPIENT_ID = "22222222-2222-4222-8222-222222222201";
const COURIER_ID = "33333333-3333-4333-8333-333333333301";
const OTHER_COURIER_ID = "33333333-3333-4333-8333-333333333302";
const ADMIN_ID = "44444444-4444-4444-8444-444444444401";

const NOW = new Date("2026-12-04T12:00:00.000Z");
const FUTURE_SAFE_UNTIL = "2026-12-04T15:00:00.000Z";
const EXPIRED_SAFE_UNTIL = "2026-12-04T11:59:59.000Z";

describe("Handover state machine transitions", () => {
  it("allows verified courier to accept claimed pickup before expiry", () => {
    const res = canTransitionClaim({
      currentStatus: "claimed",
      action: "assign_courier",
      actorRole: "courier",
      actorId: COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: null,
      donorId: DONOR_ID,
      listingSafeUntil: FUTURE_SAFE_UNTIL,
      now: NOW,
    });

    expect(res).toEqual({ allowed: true, nextStatus: "en_route" });
  });

  it("blocks recipient from accepting courier assignment", () => {
    const res = canTransitionClaim({
      currentStatus: "claimed",
      action: "assign_courier",
      actorRole: "recipient",
      actorId: RECIPIENT_ID,
      recipientId: RECIPIENT_ID,
      courierId: null,
      donorId: DONOR_ID,
      listingSafeUntil: FUTURE_SAFE_UNTIL,
      now: NOW,
    });

    expect(res.allowed).toBe(false);
  });

  it("hard-locks assign_courier and pickup when listing has expired", () => {
    const assignExpired = canTransitionClaim({
      currentStatus: "claimed",
      action: "assign_courier",
      actorRole: "courier",
      actorId: COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: null,
      donorId: DONOR_ID,
      listingSafeUntil: EXPIRED_SAFE_UNTIL,
      now: NOW,
    });
    expect(assignExpired.allowed).toBe(false);

    const pickupExpired = canTransitionClaim({
      currentStatus: "en_route",
      action: "pickup",
      actorRole: "courier",
      actorId: COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: COURIER_ID,
      donorId: DONOR_ID,
      listingSafeUntil: EXPIRED_SAFE_UNTIL,
      now: NOW,
    });
    expect(pickupExpired.allowed).toBe(false);
  });

  it("allows only the assigned courier or admin to confirm pickup from en_route", () => {
    const unassignedCourier = canTransitionClaim({
      currentStatus: "en_route",
      action: "pickup",
      actorRole: "courier",
      actorId: OTHER_COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: COURIER_ID,
      donorId: DONOR_ID,
      listingSafeUntil: FUTURE_SAFE_UNTIL,
      now: NOW,
    });
    expect(unassignedCourier.allowed).toBe(false);

    const skippedState = canTransitionClaim({
      currentStatus: "claimed",
      action: "pickup",
      actorRole: "courier",
      actorId: COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: COURIER_ID,
      donorId: DONOR_ID,
      listingSafeUntil: FUTURE_SAFE_UNTIL,
      now: NOW,
    });
    expect(skippedState.allowed).toBe(false);

    const validPickup = canTransitionClaim({
      currentStatus: "en_route",
      action: "pickup",
      actorRole: "courier",
      actorId: COURIER_ID,
      recipientId: RECIPIENT_ID,
      courierId: COURIER_ID,
      donorId: DONOR_ID,
      listingSafeUntil: FUTURE_SAFE_UNTIL,
      now: NOW,
    });
    expect(validPickup).toEqual({ allowed: true, nextStatus: "picked_up" });
  });

  it("allows assigned courier, recipient, or admin to confirm delivery only from picked_up", () => {
    expect(
      canTransitionClaim({
        currentStatus: "en_route",
        action: "deliver",
        actorRole: "courier",
        actorId: COURIER_ID,
        recipientId: RECIPIENT_ID,
        courierId: COURIER_ID,
        donorId: DONOR_ID,
        listingSafeUntil: FUTURE_SAFE_UNTIL,
        now: NOW,
      }).allowed,
    ).toBe(false);

    expect(
      canTransitionClaim({
        currentStatus: "picked_up",
        action: "deliver",
        actorRole: "recipient",
        actorId: RECIPIENT_ID,
        recipientId: RECIPIENT_ID,
        courierId: COURIER_ID,
        donorId: DONOR_ID,
        listingSafeUntil: EXPIRED_SAFE_UNTIL, // Delivery allowed after pickup
        now: NOW,
      }),
    ).toEqual({ allowed: true, nextStatus: "delivered" });
  });

  it("allows cancellation from claimed/en_route by participants, and blocks cancelling delivered", () => {
    expect(
      canTransitionClaim({
        currentStatus: "claimed",
        action: "cancel",
        actorRole: "recipient",
        actorId: RECIPIENT_ID,
        recipientId: RECIPIENT_ID,
        courierId: null,
        donorId: DONOR_ID,
        listingSafeUntil: FUTURE_SAFE_UNTIL,
        now: NOW,
      }),
    ).toEqual({ allowed: true, nextStatus: "cancelled" });

    expect(
      canTransitionClaim({
        currentStatus: "picked_up",
        action: "cancel",
        actorRole: "admin",
        actorId: ADMIN_ID,
        recipientId: RECIPIENT_ID,
        courierId: COURIER_ID,
        donorId: DONOR_ID,
        listingSafeUntil: FUTURE_SAFE_UNTIL,
        now: NOW,
      }).allowed,
    ).toBe(false);
  });
});

describe("Handover code normalization and verification", () => {
  it("normalizes bare 6-char codes, lowercase inputs, and QR URIs", () => {
    expect(normalizeHandoverCode("  a1b2c3 ")).toBe("PR-A1B2C3");
    expect(normalizeHandoverCode("pr-a1b2c3")).toBe("PR-A1B2C3");
    expect(normalizeHandoverCode("panganrescue:handover:PR-A1B2C3")).toBe("PR-A1B2C3");

    expect(verifyHandoverCode("a1b2c3", "PR-A1B2C3")).toBe(true);
    expect(verifyHandoverCode("panganrescue:handover:pr-a1b2c3", "PR-A1B2C3")).toBe(true);
    expect(verifyHandoverCode("PR-999999", "PR-A1B2C3")).toBe(false);
  });
});

describe("Food safety checklist and claim transition Zod validation", () => {
  it("requires all 3 mandatory food safety checks to be true", () => {
    expect(
      validateSafetyChecklistComplete({
        packaging_intact: true,
        no_spoilage_odor: true,
        temperature_verified: true,
      }),
    ).toEqual({ valid: true, missing: [] });

    expect(
      validateSafetyChecklistComplete({
        packaging_intact: true,
        no_spoilage_odor: false,
        temperature_verified: true,
      }),
    ).toEqual({ valid: false, missing: ["no_spoilage_odor"] });

    expect(
      mandatorySafetyChecklistSchema.safeParse({
        packaging_intact: true,
        no_spoilage_odor: true,
        temperature_verified: false,
      }).success,
    ).toBe(false);
  });

  it("validates discriminated union payloads for claim transitions", () => {
    expect(claimTransitionSchema.safeParse({ action: "assign_courier" }).success).toBe(true);

    expect(
      claimTransitionSchema.safeParse({
        action: "pickup",
        handoverCode: "PR-A1B2C3",
        safetyChecklist: {
          packaging_intact: true,
          no_spoilage_odor: true,
          temperature_verified: true,
        },
      }).success,
    ).toBe(true);

    expect(
      claimTransitionSchema.safeParse({
        action: "pickup",
        handoverCode: "PR-A1B2C3",
        safetyChecklist: {
          packaging_intact: true,
          no_spoilage_odor: false,
          temperature_verified: true,
        },
      }).success,
    ).toBe(false);

    expect(claimTransitionSchema.safeParse({ action: "deliver" }).success).toBe(true);
    expect(
      claimTransitionSchema.safeParse({ action: "cancel", reason: "Kitchen closed early" }).success,
    ).toBe(true);
    expect(claimTransitionSchema.safeParse({ action: "unknown_step" }).success).toBe(false);
  });
});
