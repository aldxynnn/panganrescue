"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Truck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ORGANIZATION_TYPES, registerSchema, type RegisterInput } from "@/lib/validators/auth";
import type { OrganizationType, PublicSignupRole } from "@/types/database";

const ROLE_OPTIONS: ReadonlyArray<{
  value: PublicSignupRole;
  label: string;
  description: string;
  icon: typeof UtensilsCrossed;
}> = [
  {
    value: "donor",
    label: "Donor",
    description: "Hotels, bakeries, restaurants & supermarkets",
    icon: UtensilsCrossed,
  },
  {
    value: "recipient",
    label: "Recipient",
    description: "Street outreach, food banks & orphanages",
    icon: CheckCircle2,
  },
  {
    value: "courier",
    label: "Courier",
    description: "Volunteer riders & cold-chain transport",
    icon: Truck,
  },
];

const ORG_TYPE_LABELS: Record<OrganizationType, string> = {
  hotel: "Hotel / Hospitality Kitchen",
  bakery: "Bakery / Pastry Shop",
  restaurant: "Restaurant / Catering",
  supermarket: "Supermarket / Fresh Market",
  orphanage: "Orphanage (Panti Asuhan)",
  food_bank: "Food Bank / Distribution Hub",
  street_outreach: "Street-Outreach Volunteer Team",
  individual: "Individual Volunteer / Rider",
};

export default function RegisterPage() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const {
    register,
    watch,
    setValue,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      fullName: "",
      email: "",
      password: "",
      role: "recipient",
      organizationType: "street_outreach",
      organizationName: "",
      phone: "",
      address: "",
    },
  });

  const selectedRole = watch("role");
  const selectedOrgType = watch("organizationType");

  async function onSubmit(values: RegisterInput) {
    setServerError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          data: {
            full_name: values.fullName,
            role: values.role,
            organization_type: values.organizationType,
            organization_name: values.organizationName || null,
            phone: values.phone || null,
            address: values.address,
          },
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      if (data.session) {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      setConfirmationSent(true);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : "Unable to connect to Supabase registration service.",
      );
    }
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Back to Dispatch Feed
          </Link>
          <span className="font-mono text-xs font-semibold text-brand">PANGANRESCUE</span>
        </div>

        <Card>
          <CardHeader>
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-brand/20 bg-brand-mint px-2.5 py-0.5 text-xs font-semibold text-brand">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Partner & Volunteer Onboarding
            </div>
            <CardTitle className="text-xl">Create your PanganRescue account</CardTitle>
            <CardDescription>
              Every organization profile starts unverified until safety & identity checks complete.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {confirmationSent ? (
              <div className="space-y-4 rounded-lg border border-brand/30 bg-brand-mint p-5">
                <h2 className="text-base font-semibold text-brand">
                  Verify your email to activate access
                </h2>
                <p className="text-sm leading-relaxed text-ink-secondary">
                  We sent a confirmation link to your inbox. Once confirmed, sign in to access the
                  operations dashboard.
                </p>
                <Button asChild>
                  <Link href="/login">Proceed to Sign In</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                {serverError ? (
                  <div
                    className="rounded-md border border-status-critical/40 bg-red-50 px-3 py-2.5 text-sm text-status-critical"
                    role="alert"
                  >
                    {serverError}
                  </div>
                ) : null}

                {/* Role Selection */}
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-ink-primary">Operational Role</legend>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {ROLE_OPTIONS.map((option) => {
                      const Icon = option.icon;
                      const active = selectedRole === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => {
                            setValue("role", option.value, { shouldValidate: true });
                            if (option.value === "courier") {
                              setValue("organizationType", "individual", { shouldValidate: true });
                            } else if (option.value === "donor") {
                              setValue("organizationType", "restaurant", { shouldValidate: true });
                            } else {
                              setValue("organizationType", "street_outreach", {
                                shouldValidate: true,
                              });
                            }
                          }}
                          className={cn(
                            "flex flex-col items-start rounded-lg border p-3 text-left transition-colors min-h-[44px]",
                            active
                              ? "border-brand bg-brand-mint/70 text-ink-primary"
                              : "border-border bg-surface text-ink-secondary hover:bg-subtle",
                          )}
                        >
                          <Icon
                            className={cn("h-4 w-4", active ? "text-brand" : "text-ink-secondary")}
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span className="mt-2 text-sm font-semibold text-ink-primary">
                            {option.label}
                          </span>
                          <span className="mt-0.5 text-xs leading-snug text-ink-secondary">
                            {option.description}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {errors.role ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.role.message}
                    </p>
                  ) : null}
                </fieldset>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="fullName">Coordinator / Full Name</Label>
                    <Input id="fullName" placeholder="Dimas Prasetyo" {...register("fullName")} />
                    {errors.fullName ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.fullName.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="organizationType">Organization Type</Label>
                    <select
                      id="organizationType"
                      className="flex h-11 min-h-[44px] w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      {...register("organizationType")}
                    >
                      {ORGANIZATION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {ORG_TYPE_LABELS[type]}
                        </option>
                      ))}
                    </select>
                    {errors.organizationType ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.organizationType.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                {selectedOrgType !== "individual" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="organizationName">Organization / Team Name</Label>
                    <Input
                      id="organizationName"
                      placeholder="Komunitas Relawan Nasi Malam Dukuh Atas"
                      {...register("organizationName")}
                    />
                    {errors.organizationName ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.organizationName.message}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="email">Email Address</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="tim@organisasi.or.id"
                      {...register("email")}
                    />
                    {errors.email ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="phone">WhatsApp / Phone</Label>
                    <Input
                      id="phone"
                      type="tel"
                      placeholder="+628123456789"
                      {...register("phone")}
                    />
                    {errors.phone ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.phone.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="address">Pickup / Operational Base Address</Label>
                  <Input
                    id="address"
                    placeholder="Jl. Braga No. 57, Sumur Bandung, Kota Bandung"
                    {...register("address")}
                  />
                  {errors.address ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.address.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="password">Password</Label>
                  <Input
                    id="password"
                    type="password"
                    autoComplete="new-password"
                    placeholder="Minimum 8 characters"
                    {...register("password")}
                  />
                  {errors.password ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.password.message}
                    </p>
                  ) : null}
                </div>

                <Button type="submit" className="w-full" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      Creating account...
                    </>
                  ) : (
                    "Create Account"
                  )}
                </Button>
              </form>
            )}

            <p className="mt-5 border-t border-border pt-4 text-center text-sm text-ink-secondary">
              Already registered?{" "}
              <Link href="/login" className="font-semibold text-brand hover:underline">
                Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
