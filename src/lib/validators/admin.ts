import { z } from "zod";

export const ADMIN_FILTERABLE_ROLES = ["donor", "recipient", "courier", "admin"] as const;

export const adminOrganizationsQuerySchema = z.object({
  role: z.enum(ADMIN_FILTERABLE_ROLES).optional(),
  verified: z.enum(["true", "false"]).optional(),
  search: z.string().trim().max(100).optional(),
});

export type AdminOrganizationsQueryInput = z.infer<typeof adminOrganizationsQuerySchema>;

export const toggleOrganizationVerificationSchema = z.object({
  profileId: z.string().uuid("Profile ID must be a valid UUID."),
  verified: z.boolean({ required_error: "Verified boolean flag is required." }),
});

export type ToggleOrganizationVerificationInput = z.infer<
  typeof toggleOrganizationVerificationSchema
>;
