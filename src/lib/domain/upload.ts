export const ALLOWED_IMAGE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AllowedImageMimeType = (typeof ALLOWED_IMAGE_MIME_TYPES)[number];

export type AllowedImageExtension = "jpg" | "png" | "webp";

export const MAX_IMAGE_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXTENSION: Readonly<Record<AllowedImageMimeType, AllowedImageExtension>> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export type ImageUploadValidationResult =
  | {
      ok: true;
      mimeType: AllowedImageMimeType;
      extension: AllowedImageExtension;
    }
  | {
      ok: false;
      code: "INVALID_MIME_TYPE" | "EMPTY_FILE" | "FILE_TOO_LARGE";
      message: string;
    };

export function isAllowedImageMimeType(mimeType: string): mimeType is AllowedImageMimeType {
  return (ALLOWED_IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);
}

export function validateImageUploadMeta(params: {
  mimeType: string;
  sizeBytes: number;
}): ImageUploadValidationResult {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  if (!isAllowedImageMimeType(normalizedMime)) {
    return {
      ok: false,
      code: "INVALID_MIME_TYPE",
      message: "Only JPEG, PNG, and WebP images are permitted.",
    };
  }

  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      ok: false,
      code: "EMPTY_FILE",
      message: "Uploaded image file cannot be empty.",
    };
  }

  if (params.sizeBytes > MAX_IMAGE_UPLOAD_BYTES) {
    return {
      ok: false,
      code: "FILE_TOO_LARGE",
      message: "Image exceeds the 5 MB maximum upload size.",
    };
  }

  return {
    ok: true,
    mimeType: normalizedMime,
    extension: MIME_TO_EXTENSION[normalizedMime],
  };
}

/**
 * Verifies file header magic bytes to prevent Content-Type spoofing.
 */
export function verifyImageMagicBytes(bytes: Uint8Array, mimeType: AllowedImageMimeType): boolean {
  if (mimeType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mimeType === "image/png") {
    const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    return (
      bytes.length >= pngSignature.length &&
      pngSignature.every((expectedByte, index) => bytes[index] === expectedByte)
    );
  }

  // WebP starts with "RIFF" (0..3) and "WEBP" (8..11)
  return (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

const SAFE_SEGMENT_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
const STORAGE_PUBLIC_PATH_PREFIX = "/storage/v1/object/public/listing-images/";

/**
 * Validates that an image URL points to the PanganRescue Supabase Storage
 * `listing-images` public bucket (never `javascript:`, `data:`, or arbitrary hosts).
 */
export function isTrustedStorageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) {
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (!parsed.pathname.startsWith(STORAGE_PUBLIC_PATH_PREFIX)) {
    return false;
  }

  if (parsed.protocol === "https:") {
    if (parsed.hostname.endsWith(".supabase.co")) {
      return true;
    }
    const configuredUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (configuredUrl) {
      try {
        const configuredParsed = new URL(configuredUrl);
        if (parsed.hostname === configuredParsed.hostname) {
          return true;
        }
      } catch {
        // Ignore invalid configured URL
      }
    }
    return false;
  }

  if (
    parsed.protocol === "http:" &&
    (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost")
  ) {
    return true;
  }

  return false;
}

export function buildSafeListingImagePath(
  userId: string,
  extension: AllowedImageExtension,
  uuid: string = crypto.randomUUID(),
): string {
  const safeUserId = userId.trim();
  const safeUuid = uuid.trim();
  if (!SAFE_SEGMENT_PATTERN.test(safeUserId)) {
    throw new Error("Invalid user identifier for storage path.");
  }
  if (!SAFE_SEGMENT_PATTERN.test(safeUuid)) {
    throw new Error("Invalid UUID segment for storage path.");
  }
  return `${safeUserId}/${safeUuid}.${extension}`;
}
