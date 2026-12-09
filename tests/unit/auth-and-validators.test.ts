import type { User } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { requireApiRole, requireApiUser, type ApiAuthClient } from "@/lib/auth/api-guard";
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sanitizeAuthRedirectPath,
} from "@/lib/validators/auth";
import { claimListingSchema } from "@/lib/validators/listing";
import type { ProfileRow, UserRole } from "@/types/database";

function makeMockUser(id = "22222222-2222-4222-8222-222222222201"): User {
  return {
    id,
    app_metadata: {},
    user_metadata: {},
    aud: "authenticated",
    created_at: "2026-12-01T00:00:00.000Z",
    email: "koordinator@nasimalamjakarta.example.id",
  } as User;
}

function makeMockProfile(role: UserRole): ProfileRow {
  return {
    id: "22222222-2222-4222-8222-222222222201",
    full_name: "Dimas Prasetyo",
    organization_name: "Komunitas Relawan Nasi Malam",
    organization_type: "street_outreach",
    role,
    phone: "+628151100501",
    verified: true,
    location: null,
    address: "Jakarta Pusat",
    created_at: "2026-12-01T00:00:00.000Z",
  };
}

function makeMockClient(user: User | null, profile: ProfileRow | null): ApiAuthClient {
  return {
    auth: {
      getUser: async () => ({
        data: { user },
        error: user ? null : { message: "No session" },
      }),
    },
    fetchProfile: async () => profile,
  };
}

describe("API auth guards return JSON 401/403 without NEXT_REDIRECT", () => {
  it("returns 401 JSON when Supabase is unconfigured (demo fallback mode)", async () => {
    const prevUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const prevKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    process.env.NEXT_PUBLIC_SUPABASE_URL = "";
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "";

    try {
      const result = await requireApiUser();
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.response.status).toBe(401);
        const body = (await result.response.json()) as { error: { code: string } };
        expect(body.error.code).toBe("UNAUTHORIZED");
      }
    } finally {
      process.env.NEXT_PUBLIC_SUPABASE_URL = prevUrl;
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = prevKey;
    }
  });

  it("returns 401 JSON when no authenticated user exists", async () => {
    const result = await requireApiUser(makeMockClient(null, null));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(401);
      const body = (await result.response.json()) as { error: { code: string } };
      expect(body.error.code).toBe("UNAUTHORIZED");
    }
  });

  it("returns 403 JSON when user role is not permitted", async () => {
    const client = makeMockClient(makeMockUser(), makeMockProfile("courier"));
    const result = await requireApiRole(["recipient", "admin"], client);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.response.status).toBe(403);
      const body = (await result.response.json()) as { error: { code: string } };
      expect(body.error.code).toBe("FORBIDDEN");
    }
  });

  it("succeeds with user and profile when role is permitted", async () => {
    const client = makeMockClient(makeMockUser(), makeMockProfile("recipient"));
    const result = await requireApiRole(["recipient", "admin"], client);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profile.role).toBe("recipient");
      expect(result.user.id).toBe("22222222-2222-4222-8222-222222222201");
    }
  });
});

describe("Zod auth and claim validators", () => {
  it("validates login credentials", () => {
    expect(
      loginSchema.safeParse({
        email: "ops@bragapermai.example.id",
        password: "Password123!",
      }).success,
    ).toBe(true);

    expect(
      loginSchema.safeParse({
        email: "invalid-email",
        password: "short",
      }).success,
    ).toBe(false);
  });

  it("requires organizationName for non-individual accounts, matching confirmPassword, coords, accepted terms, and forbids admin signup", () => {
    const validStreetOutreach = registerSchema.safeParse({
      fullName: "Nadia Kusuma",
      email: "tim@pedulibandung.example.id",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      role: "recipient",
      organizationType: "street_outreach",
      organizationName: "Relawan Jalanan Braga",
      phone: "+628172200502",
      address: "Jl. Braga No. 57, Bandung",
      latitude: -6.9178,
      longitude: 107.6094,
      acceptTerms: true,
    });
    expect(validStreetOutreach.success).toBe(true);

    const mismatchedPassword = registerSchema.safeParse({
      fullName: "Nadia Kusuma",
      email: "tim@pedulibandung.example.id",
      password: "StrongPassword123!",
      confirmPassword: "DifferentPassword123!",
      role: "recipient",
      organizationType: "street_outreach",
      organizationName: "Relawan Jalanan Braga",
      address: "Jl. Braga No. 57, Bandung",
      latitude: -6.9178,
      longitude: 107.6094,
      acceptTerms: true,
    });
    expect(mismatchedPassword.success).toBe(false);

    const unacceptedTerms = registerSchema.safeParse({
      fullName: "Nadia Kusuma",
      email: "tim@pedulibandung.example.id",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      role: "recipient",
      organizationType: "street_outreach",
      organizationName: "Relawan Jalanan Braga",
      address: "Jl. Braga No. 57, Bandung",
      latitude: -6.9178,
      longitude: 107.6094,
      acceptTerms: false,
    });
    expect(unacceptedTerms.success).toBe(false);

    const missingOrgName = registerSchema.safeParse({
      fullName: "Nadia Kusuma",
      email: "tim@pedulibandung.example.id",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      role: "recipient",
      organizationType: "orphanage",
      organizationName: "",
      address: "Jl. Dipati Ukur, Bandung",
      latitude: -6.8915,
      longitude: 107.6191,
      acceptTerms: true,
    });
    expect(missingOrgName.success).toBe(false);

    const adminEscalationAttempt = registerSchema.safeParse({
      fullName: "Intruder",
      email: "intruder@example.id",
      password: "StrongPassword123!",
      confirmPassword: "StrongPassword123!",
      role: "admin",
      organizationType: "individual",
      address: "Jakarta Pusat",
      latitude: -6.1944,
      longitude: 106.8229,
      acceptTerms: true,
    });
    expect(adminEscalationAttempt.success).toBe(false);
  });

  it("validates forgot/reset password schemas and sanitizes auth redirect paths", () => {
    expect(forgotPasswordSchema.safeParse({ email: "ops@braga.id" }).success).toBe(true);
    expect(forgotPasswordSchema.safeParse({ email: "invalid" }).success).toBe(false);

    expect(
      resetPasswordSchema.safeParse({
        password: "NewStrongPassword1!",
        confirmPassword: "NewStrongPassword1!",
      }).success,
    ).toBe(true);
    expect(
      resetPasswordSchema.safeParse({
        password: "NewStrongPassword1!",
        confirmPassword: "WrongPassword1!",
      }).success,
    ).toBe(false);

    expect(sanitizeAuthRedirectPath("/reset-password")).toBe("/reset-password");
    expect(sanitizeAuthRedirectPath("https://evil.example.com")).toBe("/dashboard");
    expect(sanitizeAuthRedirectPath("//evil.example.com")).toBe("/dashboard");
    expect(sanitizeAuthRedirectPath(null)).toBe("/dashboard");
  });

  it("validates claim payload UUID and positive integer portions", () => {
    expect(
      claimListingSchema.safeParse({
        listingId: "aaaa1111-1111-4111-8111-111111111101",
        portions: 25,
      }).success,
    ).toBe(true);

    expect(
      claimListingSchema.safeParse({
        listingId: "not-a-uuid",
        portions: 0,
      }).success,
    ).toBe(false);
  });
});
