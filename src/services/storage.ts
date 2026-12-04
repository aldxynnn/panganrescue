import {
  buildSafeListingImagePath,
  validateImageUploadMeta,
  verifyImageMagicBytes,
  type AllowedImageMimeType,
} from "@/lib/domain/upload";
import { ServiceError, type AppSupabaseClient } from "@/services/listings";

export const LISTING_IMAGES_BUCKET = "listing-images";

export interface UploadedListingImage {
  url: string;
  path: string;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
}

export async function uploadListingImage(
  supabase: AppSupabaseClient,
  userId: string,
  file: File,
): Promise<UploadedListingImage> {
  const metaCheck = validateImageUploadMeta({
    mimeType: file.type,
    sizeBytes: file.size,
  });

  if (!metaCheck.ok) {
    const status = metaCheck.code === "FILE_TOO_LARGE" ? 413 : 400;
    throw new ServiceError(status, metaCheck.code, metaCheck.message);
  }

  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!verifyImageMagicBytes(bytes, metaCheck.mimeType)) {
    throw new ServiceError(
      400,
      "INVALID_IMAGE_SIGNATURE",
      "File contents do not match the declared JPEG, PNG, or WebP format.",
    );
  }

  const storagePath = buildSafeListingImagePath(userId, metaCheck.extension);

  const { error: uploadError } = await supabase.storage
    .from(LISTING_IMAGES_BUCKET)
    .upload(storagePath, bytes, {
      contentType: metaCheck.mimeType,
      upsert: false,
      cacheControl: "3600",
    });

  if (uploadError) {
    throw new ServiceError(
      500,
      "STORAGE_UPLOAD_FAILED",
      uploadError.message || "Unable to store listing photo.",
    );
  }

  const { data: publicUrlData } = supabase.storage
    .from(LISTING_IMAGES_BUCKET)
    .getPublicUrl(storagePath);

  return {
    url: publicUrlData.publicUrl,
    path: storagePath,
    mimeType: metaCheck.mimeType,
    sizeBytes: file.size,
  };
}
