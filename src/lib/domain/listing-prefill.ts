import { isTrustedStorageUrl } from "@/lib/domain/upload";
import {
  FOOD_CATEGORIES,
  STORAGE_TYPES,
  type CreateListingInput,
  type FoodCategory,
} from "@/lib/validators/listing";
import type { EnrichedSurplusListing } from "@/services/listings";
import type { StorageType } from "@/types/database";

const DEFAULT_FALLBACK_LAT = -6.1823;
const DEFAULT_FALLBACK_LNG = 106.8342;
const DEFAULT_REPOST_WINDOW_HOURS = 4;

export interface DuplicateListingPrefill {
  title: string;
  foodCategory: FoodCategory;
  storageType: StorageType;
  quantityPortions: number;
  weightKg: number;
  safeUntil: string;
  pickupAddress: string;
  latitude: number;
  longitude: number;
  imageUrl: string;
  safetyNotes: string;
}

function toSafeFoodCategory(raw: string): FoodCategory {
  return (FOOD_CATEGORIES as readonly string[]).includes(raw)
    ? (raw as FoodCategory)
    : "prepared_meal";
}

function toSafeStorageType(raw: string): StorageType {
  return (STORAGE_TYPES as readonly string[]).includes(raw) ? (raw as StorageType) : "chilled";
}

/**
 * Builds clean, validated CreateListingForm default values from a historical listing,
 * always assigning a fresh future safe-until window so expired timestamps are never reused.
 */
export function buildDuplicateListingPrefill(
  listing: Pick<
    EnrichedSurplusListing,
    | "title"
    | "food_category"
    | "storage_type"
    | "quantity_portions"
    | "weight_kg"
    | "pickup_address"
    | "latitude"
    | "longitude"
    | "image_url"
    | "safety_notes"
  >,
  now: Date = new Date(),
): DuplicateListingPrefill {
  const safePortions = Math.min(5000, Math.max(1, Math.round(listing.quantity_portions || 1)));
  const safeWeight = Math.min(
    5000,
    Math.max(0.1, Number((Number(listing.weight_kg) || 1).toFixed(2))),
  );
  const safeLat =
    listing.latitude !== null &&
    Number.isFinite(listing.latitude) &&
    listing.latitude >= -90 &&
    listing.latitude <= 90
      ? listing.latitude
      : DEFAULT_FALLBACK_LAT;
  const safeLng =
    listing.longitude !== null &&
    Number.isFinite(listing.longitude) &&
    listing.longitude >= -180 &&
    listing.longitude <= 180
      ? listing.longitude
      : DEFAULT_FALLBACK_LNG;

  const safeImageUrl =
    listing.image_url && isTrustedStorageUrl(listing.image_url) ? listing.image_url : "";

  const freshSafeUntil = new Date(
    now.getTime() + DEFAULT_REPOST_WINDOW_HOURS * 60 * 60 * 1000,
  ).toISOString();

  return {
    title: listing.title.trim().slice(0, 120),
    foodCategory: toSafeFoodCategory(listing.food_category),
    storageType: toSafeStorageType(listing.storage_type),
    quantityPortions: safePortions,
    weightKg: safeWeight,
    safeUntil: freshSafeUntil,
    pickupAddress: listing.pickup_address.trim().slice(0, 300),
    latitude: safeLat,
    longitude: safeLng,
    imageUrl: safeImageUrl,
    safetyNotes: (listing.safety_notes ?? "").trim().slice(0, 500),
  };
}

export type DuplicatePrefillInput = Partial<CreateListingInput>;
