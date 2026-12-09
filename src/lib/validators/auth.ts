import { z } from "zod";

export const ORGANIZATION_TYPES = [
  "hotel",
  "bakery",
  "restaurant",
  "supermarket",
  "orphanage",
  "food_bank",
  "street_outreach",
  "individual",
] as const;

export const PUBLIC_SIGNUP_ROLES = ["donor", "recipient", "courier"] as const;

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(8, "Password must be at least 8 characters."),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
});

export const resetPasswordSchema = z
  .object({
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(72, "Password must be 72 characters or fewer."),
    confirmPassword: z.string().min(1, "Please confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(100, "Full name must be 100 characters or fewer."),
    email: z.string().trim().email("Enter a valid email address."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .max(72, "Password must be 72 characters or fewer."),
    confirmPassword: z.string().min(1, "Please confirm your password."),
    role: z.enum(PUBLIC_SIGNUP_ROLES, {
      errorMap: () => ({ message: "Select a valid operational role." }),
    }),
    organizationType: z.enum(ORGANIZATION_TYPES, {
      errorMap: () => ({ message: "Select a valid organization type." }),
    }),
    organizationName: z
      .string()
      .trim()
      .max(140, "Organization name must be 140 characters or fewer.")
      .optional()
      .or(z.literal("")),
    phone: z
      .string()
      .trim()
      .regex(
        /^(\+62|62|0)[0-9]{8,13}$/,
        "Enter a valid Indonesian phone number (e.g. +628123456789).",
      )
      .optional()
      .or(z.literal("")),
    address: z
      .string()
      .trim()
      .min(5, "Operational address must be at least 5 characters.")
      .max(240, "Address must be 240 characters or fewer."),
    latitude: z
      .number({ invalid_type_error: "Select a valid latitude on the map." })
      .finite("Latitude must be finite.")
      .min(-90, "Latitude must be between -90 and 90.")
      .max(90, "Latitude must be between -90 and 90."),
    longitude: z
      .number({ invalid_type_error: "Select a valid longitude on the map." })
      .finite("Longitude must be finite.")
      .min(-180, "Longitude must be between -180 and 180.")
      .max(180, "Longitude must be between -180 and 180."),
    acceptTerms: z.boolean().refine((accepted) => accepted === true, {
      message: "You must accept the Terms & Conditions to create an account.",
    }),
  })
  .superRefine((data, ctx) => {
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["confirmPassword"],
        message: "Passwords do not match.",
      });
    }

    if (
      data.organizationType !== "individual" &&
      (!data.organizationName || data.organizationName.trim().length < 2)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["organizationName"],
        message: "Organization name is required for non-individual accounts.",
      });
    }
  });

/**
 * Ensures post-auth redirects strictly remain on safe relative same-origin paths.
 */
export function sanitizeAuthRedirectPath(nextPath: string | null | undefined): string {
  if (!nextPath) {
    return "/dashboard";
  }
  const trimmed = nextPath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return "/dashboard";
  }
  return trimmed;
}

export type LoginInput = z.infer<typeof loginSchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
