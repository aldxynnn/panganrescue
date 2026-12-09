import { describe, expect, it } from "vitest";
import { evaluateUrgentSurplusAlert, formatAlertRemainingShort } from "@/lib/domain/urgent-alerts";
import {
  buildGoogleMapsDirectionsUrl,
  buildWhatsAppCoordinationMessage,
  buildWhatsAppCoordinationUrl,
  normalizeIndonesianPhone,
} from "@/lib/domain/whatsapp";

describe("Indonesian phone normalization and WhatsApp coordination templates", () => {
  it("normalizes 08..., +62 8..., 6208..., 8..., and formatted numbers cleanly", () => {
    expect(normalizeIndonesianPhone("0812-3456-7890")).toBe("6281234567890");
    expect(normalizeIndonesianPhone("+62 812 3456 7890")).toBe("6281234567890");
    expect(normalizeIndonesianPhone("(0813) 9876.5432")).toBe("6281398765432");
    expect(normalizeIndonesianPhone("+62 0812-1111-2222")).toBe("6281211112222");
    expect(normalizeIndonesianPhone("0062 815 9988 7766")).toBe("6281599887766");
    expect(normalizeIndonesianPhone("81234567890")).toBe("6281234567890");
  });

  it("returns null for empty, non-numeric, or implausibly short phone strings", () => {
    expect(normalizeIndonesianPhone(null)).toBeNull();
    expect(normalizeIndonesianPhone("")).toBeNull();
    expect(normalizeIndonesianPhone("   ")).toBeNull();
    expect(normalizeIndonesianPhone("abc-def")).toBeNull();
    expect(normalizeIndonesianPhone("0812")).toBeNull();
  });

  it("builds Google Maps navigation links from coordinates or address fallback", () => {
    expect(buildGoogleMapsDirectionsUrl(-6.1823, 106.8342)).toBe(
      "https://www.google.com/maps/dir/?api=1&destination=-6.1823,106.8342",
    );
    expect(buildGoogleMapsDirectionsUrl(null, null, "Jl. Braga No. 57, Bandung")).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=Jl.%20Braga",
    );
  });

  it("generates complete WhatsApp coordination URL with tracking code, food name, address, deadline, and Maps URL", () => {
    const url = buildWhatsAppCoordinationUrl({
      phone: "0812-3456-7890",
      handoverCode: "PR-A1B2C3",
      foodTitle: "Nasi Box Banquet Menteng",
      pickupAddress: "Loading Dock B, Hotel Aryaduta Menteng",
      safeUntil: "2026-12-09T14:00:00.000Z",
      latitude: -6.1823,
      longitude: 106.8342,
      portions: 60,
      counterpartyName: "Chef Hendra",
      locale: "id",
    });

    expect(url).not.toBeNull();
    expect(url).toMatch(/^https:\/\/wa\.me\/6281234567890\?text=/);

    const decoded = decodeURIComponent((url ?? "").split("?text=")[1] ?? "");
    expect(decoded).toContain("PR-A1B2C3");
    expect(decoded).toContain("Nasi Box Banquet Menteng");
    expect(decoded).toContain("Loading Dock B, Hotel Aryaduta Menteng");
    expect(decoded).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=-6.1823,106.8342",
    );
    expect(decoded).toContain("WIB");

    const enMessage = buildWhatsAppCoordinationMessage({
      handoverCode: "PR-Z9Y8X7",
      foodTitle: "Assorted Croissants",
      pickupAddress: "Jl. Braga 57, Bandung",
      safeUntil: "2026-12-09T14:00:00.000Z",
      latitude: -6.9178,
      longitude: 107.6094,
      locale: "en",
    });
    expect(enMessage).toContain("Tracking Code: PR-Z9Y8X7");
    expect(enMessage).toContain(
      "https://www.google.com/maps/dir/?api=1&destination=-6.9178,107.6094",
    );
  });

  it("returns null without phone unless allowPhoneFallback is true", () => {
    const base = {
      handoverCode: "PR-A1B2C3",
      foodTitle: "Paket Bento",
      pickupAddress: "Jl. Sudirman",
      safeUntil: "2026-12-09T14:00:00.000Z",
    };
    expect(buildWhatsAppCoordinationUrl({ ...base, phone: null })).toBeNull();
    expect(
      buildWhatsAppCoordinationUrl({ ...base, phone: null, allowPhoneFallback: true }),
    ).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });
});

describe("Urgent realtime surplus alert evaluation (<2h inside active radius)", () => {
  const now = new Date("2026-12-09T12:00:00.000Z");
  const jakartaCenter = { latitude: -6.1944, longitude: 106.8229 };

  it("triggers alert for new active listing < 2h remaining within active radius", () => {
    const res = evaluateUrgentSurplusAlert({
      listing: {
        id: "listing-urgent-1",
        title: "Nasi Box Menteng Mendesak",
        status: "available",
        safe_until: new Date(now.getTime() + 75 * 60_000).toISOString(),
        quantity_portions: 45,
        weight_kg: 18,
        pickup_address: "Menteng, Jakarta Pusat",
        location: "SRID=4326;POINT(106.8342 -6.1823)",
      },
      center: jakartaCenter,
      radiusKm: 10,
      now,
    });

    expect(res.match).toBe(true);
    if (res.match) {
      expect(res.alert.id).toBe("listing-urgent-1");
      expect(res.alert.distanceKm).toBeLessThan(3);
      expect(formatAlertRemainingShort(res.alert.remainingMs, "id")).toBe("1j 15m");
      expect(formatAlertRemainingShort(res.alert.remainingMs, "en")).toBe("1h 15m");
    }
  });

  it("ignores listings with >= 2h remaining, expired, claimed, or outside active radius", () => {
    const notUrgent = evaluateUrgentSurplusAlert({
      listing: {
        id: "listing-fresh",
        title: "Roti Segar 3 Jam",
        status: "available",
        safe_until: new Date(now.getTime() + 180 * 60_000).toISOString(),
        latitude: -6.1823,
        longitude: 106.8342,
      },
      center: jakartaCenter,
      radiusKm: 10,
      now,
    });
    expect(notUrgent).toEqual({ match: false, reason: "not_urgent" });

    const outsideRadius = evaluateUrgentSurplusAlert({
      listing: {
        id: "listing-bandung",
        title: "Croissant Braga Mendesak",
        status: "urgent",
        safe_until: new Date(now.getTime() + 45 * 60_000).toISOString(),
        latitude: -6.9178,
        longitude: 107.6094,
      },
      center: jakartaCenter,
      radiusKm: 10,
      now,
    });
    expect(outsideRadius).toEqual({ match: false, reason: "outside_radius" });

    const claimed = evaluateUrgentSurplusAlert({
      listing: {
        id: "listing-claimed",
        title: "Sudah Diklaim",
        status: "claimed",
        safe_until: new Date(now.getTime() + 45 * 60_000).toISOString(),
        latitude: -6.1823,
        longitude: 106.8342,
      },
      center: jakartaCenter,
      radiusKm: 10,
      now,
    });
    expect(claimed).toEqual({ match: false, reason: "inactive_status" });
  });
});
