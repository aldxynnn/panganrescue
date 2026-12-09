import { z } from "zod";
import { isTrustedStorageUrl } from "@/lib/domain/upload";

export const safetyChecklistSchema = z.object({
  packaging_intact: z.boolean(),
  no_spoilage_odor: z.boolean(),
  temperature_verified: z.boolean(),
  allergen_labeled: z.boolean().optional(),
  notes: z.string().trim().max(300, "Checklist notes must be 300 characters or fewer.").optional(),
});

export const mandatorySafetyChecklistSchema = safetyChecklistSchema
  .refine((val) => val.packaging_intact === true, {
    message: "Packaging integrity must be verified before pickup.",
    path: ["packaging_intact"],
  })
  .refine((val) => val.no_spoilage_odor === true, {
    message: "No spoilage odor check must pass before pickup.",
    path: ["no_spoilage_odor"],
  })
  .refine((val) => val.temperature_verified === true, {
    message: "Proper storage temperature must be verified before pickup.",
    path: ["temperature_verified"],
  });

export const claimTransitionSchema = z
  .discriminatedUnion("action", [
    z.object({
      action: z.literal("assign_courier"),
    }),
    z.object({
      action: z.literal("pickup"),
      handoverCode: z
        .string()
        .trim()
        .min(6, "Enter the 6-character or PR-XXXXXX handover code.")
        .max(40, "Handover code is too long."),
      safetyChecklist: mandatorySafetyChecklistSchema,
      photoUrl: z
        .union([
          z
            .string()
            .url("Photo URL must be a valid URL.")
            .refine(
              isTrustedStorageUrl,
              "Image URL must reference the PanganRescue listing-images storage bucket.",
            ),
          z.literal(""),
        ])
        .nullable()
        .optional(),
    }),
    z.object({
      action: z.literal("deliver"),
      photoUrl: z
        .union([
          z
            .string()
            .url("Photo URL must be a valid URL.")
            .refine(
              isTrustedStorageUrl,
              "Image URL must reference the PanganRescue listing-images storage bucket.",
            ),
          z.literal(""),
        ])
        .nullable()
        .optional(),
      podLat: z
        .number({ invalid_type_error: "POD latitude must be a finite number." })
        .finite()
        .min(-90, "POD latitude must be between -90 and 90.")
        .max(90, "POD latitude must be between -90 and 90.")
        .nullable()
        .optional(),
      podLng: z
        .number({ invalid_type_error: "POD longitude must be a finite number." })
        .finite()
        .min(-180, "POD longitude must be between -180 and 180.")
        .max(180, "POD longitude must be between -180 and 180.")
        .nullable()
        .optional(),
    }),
    z.object({
      action: z.literal("cancel"),
      reason: z
        .string()
        .trim()
        .max(300, "Cancellation reason must be 300 characters or fewer.")
        .optional(),
    }),
  ])
  .superRefine((val, ctx) => {
    if (val.action === "deliver") {
      const hasLat = val.podLat !== undefined && val.podLat !== null;
      const hasLng = val.podLng !== undefined && val.podLng !== null;
      if (hasLat !== hasLng) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Both podLat and podLng must be provided together.",
          path: ["podLat"],
        });
      }
    }
  });

export type ClaimTransitionInput = z.infer<typeof claimTransitionSchema>;

export const claimsQuerySchema = z.object({
  scope: z.enum(["mine", "available_pickups", "donor", "all"]).optional(),
  status: z.enum(["claimed", "en_route", "picked_up", "delivered", "cancelled"]).optional(),
});

export type ClaimsQueryInput = z.infer<typeof claimsQuerySchema>;
