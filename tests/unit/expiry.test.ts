import { describe, expect, it } from "vitest";
import {
  URGENT_WINDOW_MS,
  VISUAL_OK_WINDOW_MS,
  canClaimListing,
  canPickUpListing,
  computeRemainingMs,
  formatCountdown,
  resolveExpiryStatus,
  resolveVisualUrgency,
} from "@/lib/domain/expiry";

const BASE_NOW = new Date("2026-12-04T12:00:00.000Z");

describe("expiry domain state machine", () => {
  it("computes remaining milliseconds accurately and rejects invalid timestamps", () => {
    const safeUntil = new Date(BASE_NOW.getTime() + 90_000);
    expect(computeRemainingMs(safeUntil.toISOString(), BASE_NOW)).toBe(90_000);
    expect(() => computeRemainingMs("not-a-date", BASE_NOW)).toThrow();
  });

  it("enforces >2h available, <=2h urgent, and <=0s expired", () => {
    const justOverTwoHours = new Date(BASE_NOW.getTime() + URGENT_WINDOW_MS + 1000);
    const exactTwoHours = new Date(BASE_NOW.getTime() + URGENT_WINDOW_MS);
    const oneSecondLeft = new Date(BASE_NOW.getTime() + 1000);
    const exactZero = new Date(BASE_NOW.getTime());
    const pastFiveMinutes = new Date(BASE_NOW.getTime() - 5 * 60_000);

    expect(resolveExpiryStatus("available", justOverTwoHours, BASE_NOW)).toBe("available");
    expect(resolveExpiryStatus("available", exactTwoHours, BASE_NOW)).toBe("urgent");
    expect(resolveExpiryStatus("available", oneSecondLeft, BASE_NOW)).toBe("urgent");
    expect(resolveExpiryStatus("available", exactZero, BASE_NOW)).toBe("expired");
    expect(resolveExpiryStatus("urgent", pastFiveMinutes, BASE_NOW)).toBe("expired");
  });

  it("hard-locks claimed and picked_up listings when safe_until lapses while preserving terminal states", () => {
    const past = new Date(BASE_NOW.getTime() - 1000);
    const future = new Date(BASE_NOW.getTime() + 30 * 60_000);

    expect(resolveExpiryStatus("claimed", future, BASE_NOW)).toBe("claimed");
    expect(resolveExpiryStatus("picked_up", future, BASE_NOW)).toBe("picked_up");
    expect(resolveExpiryStatus("claimed", past, BASE_NOW)).toBe("expired");
    expect(resolveExpiryStatus("picked_up", past, BASE_NOW)).toBe("expired");

    expect(resolveExpiryStatus("delivered", past, BASE_NOW)).toBe("delivered");
    expect(resolveExpiryStatus("cancelled", past, BASE_NOW)).toBe("cancelled");
  });

  it("maps 4-tier visual urgency tokens cleanly", () => {
    const overFourHours = new Date(BASE_NOW.getTime() + VISUAL_OK_WINDOW_MS + 1000);
    const threeHours = new Date(BASE_NOW.getTime() + 3 * 60 * 60_000);
    const exactTwoHours = new Date(BASE_NOW.getTime() + URGENT_WINDOW_MS);
    const underTwoHours = new Date(BASE_NOW.getTime() + URGENT_WINDOW_MS - 1000);
    const expired = new Date(BASE_NOW.getTime());

    expect(resolveVisualUrgency(overFourHours, BASE_NOW)).toBe("ok");
    expect(resolveVisualUrgency(threeHours, BASE_NOW)).toBe("urgent");
    expect(resolveVisualUrgency(exactTwoHours, BASE_NOW)).toBe("urgent");
    expect(resolveVisualUrgency(underTwoHours, BASE_NOW)).toBe("critical");
    expect(resolveVisualUrgency(expired, BASE_NOW)).toBe("expired");
  });

  it("enforces claim and pickup safety predicates", () => {
    const future = new Date(BASE_NOW.getTime() + 45 * 60_000);
    const past = new Date(BASE_NOW.getTime() - 1000);

    expect(canClaimListing("available", future, BASE_NOW)).toBe(true);
    expect(canClaimListing("urgent", future, BASE_NOW)).toBe(true);
    expect(canClaimListing("claimed", future, BASE_NOW)).toBe(false);
    expect(canClaimListing("available", past, BASE_NOW)).toBe(false);

    expect(canPickUpListing("claimed", future, BASE_NOW)).toBe(true);
    expect(canPickUpListing("claimed", past, BASE_NOW)).toBe(false);
    expect(canPickUpListing("available", future, BASE_NOW)).toBe(false);
  });

  it("formats HH:MM:SS countdowns without jitter", () => {
    expect(formatCountdown(0)).toBe("00:00:00");
    expect(formatCountdown(-15_000)).toBe("00:00:00");
    expect(formatCountdown(Number.NaN)).toBe("00:00:00");
    expect(formatCountdown(3_661_000)).toBe("01:01:01");
    expect(formatCountdown(45 * 60 * 1000 + 9_000)).toBe("00:45:09");
  });
});
