import { describe, expect, it } from "vitest";
import {
  buildSafeListingImagePath,
  MAX_IMAGE_UPLOAD_BYTES,
  validateImageUploadMeta,
  verifyImageMagicBytes,
} from "@/lib/domain/upload";
import {
  createListingSchema,
  listingsQuerySchema,
  updateListingSchema,
} from "@/lib/validators/listing";

describe("Listing image upload security validation", () => {
  it("accepts JPEG, PNG, and WebP up to exactly 5 MB", () => {
    expect(validateImageUploadMeta({ mimeType: "image/jpeg", sizeBytes: 1024 })).toEqual({
      ok: true,
      mimeType: "image/jpeg",
      extension: "jpg",
    });

    expect(
      validateImageUploadMeta({
        mimeType: "image/png",
        sizeBytes: MAX_IMAGE_UPLOAD_BYTES,
      }),
    ).toEqual({
      ok: true,
      mimeType: "image/png",
      extension: "png",
    });

    expect(validateImageUploadMeta({ mimeType: "image/webp", sizeBytes: 256_000 })).toEqual({
      ok: true,
      mimeType: "image/webp",
      extension: "webp",
    });
  });

  it("rejects disallowed MIME types, empty files, and payloads over 5 MB", () => {
    const svgCheck = validateImageUploadMeta({ mimeType: "image/svg+xml", sizeBytes: 512 });
    expect(svgCheck.ok).toBe(false);
    if (!svgCheck.ok) {
      expect(svgCheck.code).toBe("INVALID_MIME_TYPE");
    }

    const emptyCheck = validateImageUploadMeta({ mimeType: "image/jpeg", sizeBytes: 0 });
    expect(emptyCheck.ok).toBe(false);
    if (!emptyCheck.ok) {
      expect(emptyCheck.code).toBe("EMPTY_FILE");
    }

    const tooLargeCheck = validateImageUploadMeta({
      mimeType: "image/png",
      sizeBytes: MAX_IMAGE_UPLOAD_BYTES + 1,
    });
    expect(tooLargeCheck.ok).toBe(false);
    if (!tooLargeCheck.ok) {
      expect(tooLargeCheck.code).toBe("FILE_TOO_LARGE");
    }
  });

  it("verifies JPEG, PNG, and WebP magic bytes and rejects spoofed headers", () => {
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const textBytes = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x3e]);

    expect(verifyImageMagicBytes(jpegBytes, "image/jpeg")).toBe(true);
    expect(verifyImageMagicBytes(pngBytes, "image/png")).toBe(true);
    expect(verifyImageMagicBytes(webpBytes, "image/webp")).toBe(true);

    expect(verifyImageMagicBytes(textBytes, "image/jpeg")).toBe(false);
    expect(verifyImageMagicBytes(jpegBytes, "image/png")).toBe(false);
  });

  it("builds UUID-scoped storage paths and rejects path traversal", () => {
    const userId = "11111111-1111-4111-8111-111111111101";
    const fileUuid = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

    expect(buildSafeListingImagePath(userId, "jpg", fileUuid)).toBe(`${userId}/${fileUuid}.jpg`);

    expect(() => buildSafeListingImagePath("../etc", "png", fileUuid)).toThrow();
    expect(() => buildSafeListingImagePath(userId, "webp", "../../evil")).toThrow();
  });
});

describe("Surplus listing create and update Zod validators", () => {
  const futureIso = new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString();
  const pastIso = new Date(Date.now() - 60 * 1000).toISOString();

  it("accepts valid surplus listing payloads with future safeUntil", () => {
    const parsed = createListingSchema.safeParse({
      title: "Nasi Box Banquet Menteng",
      foodCategory: "prepared_meal",
      storageType: "chilled",
      quantityPortions: 60,
      weightKg: 24,
      safeUntil: futureIso,
      pickupAddress: "Loading Dock B, Menteng, Jakarta Pusat",
      latitude: -6.1823,
      longitude: 106.8342,
      imageUrl: "",
      safetyNotes: "Stored at 4C in sealed food-grade boxes.",
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects past safeUntil timestamps and out-of-range coordinates", () => {
    expect(
      createListingSchema.safeParse({
        title: "Expired Batch",
        foodCategory: "bakery",
        storageType: "ambient",
        quantityPortions: 10,
        weightKg: 4,
        safeUntil: pastIso,
        pickupAddress: "Jl. Braga No. 57, Bandung",
        latitude: -6.9178,
        longitude: 107.6094,
      }).success,
    ).toBe(false);

    expect(
      createListingSchema.safeParse({
        title: "Bad Coordinates",
        foodCategory: "bakery",
        storageType: "ambient",
        quantityPortions: 10,
        weightKg: 4,
        safeUntil: futureIso,
        pickupAddress: "Jl. Braga No. 57, Bandung",
        latitude: -95,
        longitude: 107.6094,
      }).success,
    ).toBe(false);
  });

  it("validates partial updates and requires paired coordinates", () => {
    expect(updateListingSchema.safeParse({ status: "cancelled" }).success).toBe(true);
    expect(updateListingSchema.safeParse({ latitude: -6.2 }).success).toBe(false);
    expect(updateListingSchema.safeParse({}).success).toBe(false);
  });
});

describe("Listing dashboard scope", () => {
  it("keeps the default scope and rejects unknown values", () => {
    expect(listingsQuerySchema.parse({ mine: "true" }).scope).toBeUndefined();
    expect(listingsQuerySchema.parse({ mine: "true", scope: "all" }).scope).toBe("all");
    expect(listingsQuerySchema.safeParse({ mine: "true", scope: "invalid" }).success).toBe(false);
  });
});
