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
  })
  .superRefine((data, ctx) => {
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

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
