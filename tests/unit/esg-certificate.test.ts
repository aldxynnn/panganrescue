import { describe, expect, it } from "vitest";
import {
  buildSingleListingEsgData,
  buildSummaryEsgData,
  computeRescuedWeightKg,
  formatEsgPdfFilename,
  type EsgSourceListing,
} from "@/lib/domain/esg-certificate";
import { calculateCo2SavedKg } from "@/lib/domain/impact";
import { buildEsgCertificatePdfBytes } from "@/lib/pdf/esg-pdf-generator";

const FIXED_DATE = new Date("2026-12-09T10:30:00.000Z");

const DELIVERED_MEAL: EsgSourceListing = {
  id: "dddd1111-1111-4111-8111-111111111101",
  title: "Nasi Box Banquet & Ayam Panggang Menteng",
  food_category: "prepared_meal",
  quantity_portions: 80,
  weight_kg: 32.0,
  status: "delivered",
  effective_status: "delivered",
  updated_at: "2026-12-09T08:00:00.000Z",
  donor: {
    organization_name: "Hotel Aryaduta Menteng",
    full_name: "Chef Hendra Wijaya",
  },
  active_claim: {
    handover_code: "PR-A1B2C3",
    claimed_portions: 60,
    status: "delivered",
    delivered_at: "2026-12-09T08:15:00.000Z",
  },
};

const DELIVERED_PRODUCE: EsgSourceListing = {
  id: "dddd1111-1111-4111-8111-111111111102",
  title: "Paket Sayur Segar & Buah Potong BSD",
  food_category: "produce",
  quantity_portions: 100,
  weight_kg: 40.0,
  status: "delivered",
  effective_status: "delivered",
  updated_at: "2026-12-08T14:00:00.000Z",
  donor: {
    organization_name: "Hotel Aryaduta Menteng",
    full_name: "Chef Hendra Wijaya",
  },
  active_claim: {
    handover_code: "PR-D4E5F6",
    claimed_portions: 100,
    status: "delivered",
    delivered_at: "2026-12-08T14:10:00.000Z",
  },
};

describe("ESG / CSR Certificate data calculations and PDF generation", () => {
  it("computes proportional rescued weight matching confirm_claim_delivery SQL RPC", () => {
    expect(computeRescuedWeightKg(32, 80, 60)).toBe(24);
    expect(computeRescuedWeightKg(10, 3, 1)).toBe(3.33);
    expect(computeRescuedWeightKg(0.01, 100, 1)).toBe(0.01);
  });

  it("builds single-listing ESG payload consistent with /impact CO2e factors", () => {
    const payload = buildSingleListingEsgData({
      listing: DELIVERED_MEAL,
      locale: "id",
      issuedAt: FIXED_DATE,
    });

    expect(payload.issuerName).toBe("PanganRescue");
    expect(payload.donorOrganization).toBe("Hotel Aryaduta Menteng");
    expect(payload.certificateId).toMatch(/^PR-ESG-TX-20261209-[0-9A-F]{6}$/);
    expect(payload.totalPortions).toBe(60);
    expect(payload.totalWeightKg).toBe(24);
    expect(payload.totalCo2SavedKg).toBe(calculateCo2SavedKg(24, "prepared_meal")); // 67.2
    expect(payload.transactions).toHaveLength(1);
    expect(payload.transactions[0]?.handoverCode).toBe("PR-A1B2C3");
    expect(formatEsgPdfFilename(payload)).toBe("PanganRescue-ESG-PR-A1B2C3.pdf");
  });

  it("aggregates only delivered listings in donor ESG summary payload", () => {
    const cancelledListing: EsgSourceListing = {
      ...DELIVERED_PRODUCE,
      id: "dddd1111-1111-4111-8111-111111111199",
      status: "cancelled",
      effective_status: "cancelled",
    };

    const summary = buildSummaryEsgData({
      listings: [DELIVERED_MEAL, DELIVERED_PRODUCE, cancelledListing],
      donorOrganization: "Hotel Aryaduta Menteng",
      locale: "en",
      issuedAt: FIXED_DATE,
    });

    expect(summary.certificateId).toMatch(/^PR-ESG-SUM-20261209-[0-9A-F]{6}$/);
    expect(summary.totalRescues).toBe(2);
    expect(summary.totalPortions).toBe(160);
    expect(summary.totalWeightKg).toBe(64);
    expect(summary.totalCo2SavedKg).toBe(
      calculateCo2SavedKg(24, "prepared_meal") + calculateCo2SavedKg(40, "produce"),
    );
    expect(summary.transactions.map((tx) => tx.handoverCode)).toEqual(["PR-A1B2C3", "PR-D4E5F6"]);
    expect(formatEsgPdfFilename(summary)).toBe("PanganRescue-ESG-Summary-2026-12-09.pdf");
  });

  it("renders valid binary PDF documents starting with %PDF- in both ID and EN", async () => {
    const idPayload = buildSingleListingEsgData({
      listing: DELIVERED_MEAL,
      locale: "id",
      issuedAt: FIXED_DATE,
    });
    const enPayload = buildSummaryEsgData({
      listings: [DELIVERED_MEAL, DELIVERED_PRODUCE],
      locale: "en",
      issuedAt: FIXED_DATE,
    });

    const idBytes = await buildEsgCertificatePdfBytes(idPayload);
    const enBytes = await buildEsgCertificatePdfBytes(enPayload);

    expect(idBytes.byteLength).toBeGreaterThan(1000);
    expect(enBytes.byteLength).toBeGreaterThan(1000);

    const idHeader = Buffer.from(idBytes.slice(0, 5)).toString("ascii");
    const enHeader = Buffer.from(enBytes.slice(0, 5)).toString("ascii");
    expect(idHeader).toBe("%PDF-");
    expect(enHeader).toBe("%PDF-");
  });
});
