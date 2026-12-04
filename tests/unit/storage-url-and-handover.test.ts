import { describe, expect, it } from "vitest";
import { isTrustedStorageUrl } from "@/lib/domain/upload";
import { claimTransitionSchema } from "@/lib/validators/claim";
import { createListingSchema } from "@/lib/validators/listing";
import { redactHandoverCodeForActor } from "@/services/claims";

const TRUSTED_BUCKET_URL =
  "https://abcdefghijklmnop.supabase.co/storage/v1/object/public/listing-images/donor-123/photo.jpg";

describe("Trusted storage URL validation", () => {
  it("accepts public listing-images bucket URLs on supabase.co and local dev hosts", () => {
    expect(isTrustedStorageUrl(TRUSTED_BUCKET_URL)).toBe(true);
    expect(
      isTrustedStorageUrl(
        "http://127.0.0.1:54321/storage/v1/object/public/listing-images/donor-123/photo.webp",
      ),
    ).toBe(true);
    expect(
      isTrustedStorageUrl(
        "http://localhost:54321/storage/v1/object/public/listing-images/donor-123/photo.png",
      ),
    ).toBe(true);
  });

  it("rejects javascript:, data:, foreign hosts, and wrong buckets", () => {
    expect(isTrustedStorageUrl("javascript:alert(1)")).toBe(false);
    expect(isTrustedStorageUrl("data:image/png;base64,iVBORw0KGgo=")).toBe(false);
    expect(isTrustedStorageUrl("https://evil.example.com/tracker.png")).toBe(false);
    expect(
      isTrustedStorageUrl(
        "https://abcdefghijklmnop.supabase.co/storage/v1/object/public/other-bucket/photo.jpg",
      ),
    ).toBe(false);
    expect(
      isTrustedStorageUrl(
        "http://abcdefghijklmnop.supabase.co/storage/v1/object/public/listing-images/a.jpg",
      ),
    ).toBe(false);
  });

  it("enforces trusted storage URLs in listing and claim transition schemas", () => {
    const validBaseListing = {
      title: "Nasi Kotak Menteng",
      foodCategory: "prepared_meal" as const,
      storageType: "chilled" as const,
      quantityPortions: 40,
      weightKg: 16,
      safeUntil: new Date(Date.now() + 4 * 3600_000).toISOString(),
      pickupAddress: "Jl. Menteng Raya No. 12, Jakarta Pusat",
      latitude: -6.1823,
      longitude: 106.8342,
    };

    expect(
      createListingSchema.safeParse({ ...validBaseListing, imageUrl: TRUSTED_BUCKET_URL }).success,
    ).toBe(true);
    expect(createListingSchema.safeParse({ ...validBaseListing, imageUrl: "" }).success).toBe(true);
    expect(
      createListingSchema.safeParse({
        ...validBaseListing,
        imageUrl: "https://evil.example.com/pixel.png",
      }).success,
    ).toBe(false);

    expect(
      claimTransitionSchema.safeParse({
        action: "deliver",
        photoUrl: TRUSTED_BUCKET_URL,
      }).success,
    ).toBe(true);
    expect(
      claimTransitionSchema.safeParse({
        action: "deliver",
        photoUrl: "https://evil.example.com/pixel.png",
      }).success,
    ).toBe(false);
  });
});

describe("Courier handover code redaction", () => {
  it("strips handover_code for courier callers while preserving it for donor, recipient, and admin", () => {
    const sample = {
      id: "claim-1",
      handover_code: "PR-A1B2C3",
      status: "en_route",
    };

    expect(redactHandoverCodeForActor(sample, "courier").handover_code).toBe("");
    expect(redactHandoverCodeForActor(sample, "donor").handover_code).toBe("PR-A1B2C3");
    expect(redactHandoverCodeForActor(sample, "recipient").handover_code).toBe("PR-A1B2C3");
    expect(redactHandoverCodeForActor(sample, "admin").handover_code).toBe("PR-A1B2C3");
  });
});
