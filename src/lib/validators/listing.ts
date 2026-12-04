import { z } from "zod";
import { isTrustedStorageUrl } from "@/lib/domain/upload";

export const FOOD_CATEGORIES = [
  "prepared_meal",
  "bakery",
  "produce",
  "protein",
  "dairy",
  "packaged",
] as const;

export type FoodCategory = (typeof FOOD_CATEGORIES)[number];

export const FOOD_CATEGORY_LABELS: Readonly<Record<FoodCategory, string>> = {
  prepared_meal: "Prepared Meal",
  bakery: "Bakery & Pastry",
  produce: "Fresh Produce",
  protein: "Protein & Meat",
  dairy: "Dairy & Chilled Drinks",
  packaged: "Packaged Staples",
};

export const STORAGE_TYPES = ["ambient", "chilled", "frozen"] as const;

export const STORAGE_TYPE_LABELS: Readonly<Record<(typeof STORAGE_TYPES)[number], string>> = {
  ambient: "Ambient (Room Temp)",
  chilled: "Chilled (0°C–5°C)",
  frozen: "Frozen (<= -18°C)",
};

export const uuidParamSchema = z.string().uuid("Resource ID must be a valid UUID.");

const MAX_SAFE_WINDOW_DAYS = 30;

function isFutureSafeUntil(value: string): boolean {
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    return false;
  }
  const now = Date.now();
  const maxFuture = now + MAX_SAFE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  return ms > now && ms <= maxFuture;
}

export const createListingSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Listing title must be at least 3 characters.")
    .max(120, "Listing title must be 120 characters or fewer."),
  foodCategory: z.enum(FOOD_CATEGORIES, {
    errorMap: () => ({ message: "Select a valid food category." }),
  }),
  storageType: z.enum(STORAGE_TYPES, {
    errorMap: () => ({ message: "Select a valid storage temperature tier." }),
  }),
  quantityPortions: z
    .number({ invalid_type_error: "Portions must be a whole number." })
    .int("Portions must be a whole number.")
    .positive("Portions must be greater than zero.")
    .max(5000, "Portions cannot exceed 5,000."),
  weightKg: z
    .number({ invalid_type_error: "Weight must be a valid number." })
    .finite("Weight must be a finite number.")
    .min(0.1, "Weight must be at least 0.1 kg.")
    .max(5000, "Weight cannot exceed 5,000 kg."),
  safeUntil: z.string().min(1, "Safe consumption deadline is required.").refine(isFutureSafeUntil, {
    message: "Safe-until deadline must be a valid timestamp in the future (within 30 days).",
  }),
  pickupAddress: z
    .string()
    .trim()
    .min(5, "Pickup address must be at least 5 characters.")
    .max(300, "Pickup address must be 300 characters or fewer."),
  latitude: z
    .number({ invalid_type_error: "Latitude must be a number." })
    .finite()
    .min(-90, "Latitude must be between -90 and 90.")
    .max(90, "Latitude must be between -90 and 90."),
  longitude: z
    .number({ invalid_type_error: "Longitude must be a number." })
    .finite()
    .min(-180, "Longitude must be between -180 and 180.")
    .max(180, "Longitude must be between -180 and 180."),
  imageUrl: z
    .union([
      z
        .string()
        .url("Image URL must be a valid URL.")
        .refine(
          isTrustedStorageUrl,
          "Image URL must reference the PanganRescue listing-images storage bucket.",
        ),
      z.literal(""),
    ])
    .nullable()
    .optional(),
  safetyNotes: z
    .string()
    .trim()
    .max(500, "Safety notes must be 500 characters or fewer.")
    .nullable()
    .optional(),
});

export type CreateListingInput = z.infer<typeof createListingSchema>;

export const updateListingSchema = z
  .object({
    title: z.string().trim().min(3).max(120).optional(),
    foodCategory: z.enum(FOOD_CATEGORIES).optional(),
    storageType: z.enum(STORAGE_TYPES).optional(),
    quantityPortions: z.number().int().positive().max(5000).optional(),
    weightKg: z.number().finite().min(0.1).max(5000).optional(),
    safeUntil: z
      .string()
      .refine(isFutureSafeUntil, {
        message: "Safe-until deadline must be in the future (within 30 days).",
      })
      .optional(),
    pickupAddress: z.string().trim().min(5).max(300).optional(),
    latitude: z.number().finite().min(-90).max(90).optional(),
    longitude: z.number().finite().min(-180).max(180).optional(),
    imageUrl: z
      .union([
        z
          .string()
          .url("Image URL must be a valid URL.")
          .refine(
            isTrustedStorageUrl,
            "Image URL must reference the PanganRescue listing-images storage bucket.",
          ),
        z.literal(""),
      ])
      .nullable()
      .optional(),
    safetyNotes: z.string().trim().max(500).nullable().optional(),
    status: z.literal("cancelled").optional(),
  })
  .refine(
    (data) =>
      (data.latitude === undefined && data.longitude === undefined) ||
      (data.latitude !== undefined && data.longitude !== undefined),
    {
      message: "Both latitude and longitude must be provided together when updating coordinates.",
      path: ["latitude"],
    },
  )
  .refine((data) => Object.values(data).some((value) => value !== undefined), {
    message: "At least one field must be provided to update a listing.",
  });

export type UpdateListingInput = z.infer<typeof updateListingSchema>;

export const listingsQuerySchema = z.object({
  storage_type: z.enum(STORAGE_TYPES).optional(),
  food_category: z.enum(FOOD_CATEGORIES).optional(),
  urgency: z.enum(["ok", "urgent", "critical", "available"]).optional(),
  include_expired: z.enum(["true", "false"]).optional(),
  mine: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});

export type ListingsQueryInput = z.infer<typeof listingsQuerySchema>;

export const claimListingSchema = z.object({
  listingId: z.string().uuid("Listing ID must be a valid UUID."),
  portions: z
    .number({ invalid_type_error: "Portions must be a whole number." })
    .int("Portions must be a whole number.")
    .positive("Portions must be greater than zero.")
    .max(5000, "Requested portions exceed maximum single-claim limit."),
});

export type ClaimListingInput = z.infer<typeof claimListingSchema>;
