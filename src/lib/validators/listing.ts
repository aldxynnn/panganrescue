import { z } from "zod";

export const claimListingSchema = z.object({
  listingId: z.string().uuid("Listing ID must be a valid UUID."),
  portions: z
    .number({ invalid_type_error: "Portions must be a whole number." })
    .int("Portions must be a whole number.")
    .positive("Portions must be greater than zero.")
    .max(5000, "Requested portions exceed maximum single-claim limit."),
});

export type ClaimListingInput = z.infer<typeof claimListingSchema>;
