import { z } from "zod";
import {
  DEFAULT_RADIUS_KM,
  DEFAULT_SEARCH_COORDINATES,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
} from "@/lib/domain/matching";
import { FOOD_CATEGORIES, STORAGE_TYPES } from "@/lib/validators/listing";

export const nearbyListingsQuerySchema = z.object({
  lat: z.coerce
    .number({ invalid_type_error: "Latitude must be a valid number." })
    .finite("Latitude must be finite.")
    .min(-90, "Latitude must be between -90 and 90.")
    .max(90, "Latitude must be between -90 and 90.")
    .default(DEFAULT_SEARCH_COORDINATES.latitude),
  lng: z.coerce
    .number({ invalid_type_error: "Longitude must be a valid number." })
    .finite("Longitude must be finite.")
    .min(-180, "Longitude must be between -180 and 180.")
    .max(180, "Longitude must be between -180 and 180.")
    .default(DEFAULT_SEARCH_COORDINATES.longitude),
  radiusKm: z.coerce
    .number({ invalid_type_error: "Radius must be a valid number." })
    .finite("Radius must be finite.")
    .min(MIN_RADIUS_KM, `Radius must be at least ${MIN_RADIUS_KM} km.`)
    .max(MAX_RADIUS_KM, `Radius cannot exceed ${MAX_RADIUS_KM} km.`)
    .default(DEFAULT_RADIUS_KM),
  storageType: z.enum(STORAGE_TYPES).optional(),
  foodCategory: z.enum(FOOD_CATEGORIES).optional(),
});

export type NearbyListingsQueryInput = z.infer<typeof nearbyListingsQuerySchema>;
