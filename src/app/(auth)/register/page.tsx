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
import { useSearchParams } from "next/navigation";
import { useState, Suspense } from "react";
import { useForm } from "react-hook-form";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { LocationPinPicker } from "@/components/features/map/location-pin-picker";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DEFAULT_SEARCH_COORDINATES } from "@/lib/domain/matching";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { ORGANIZATION_TYPES, registerSchema, type RegisterInput } from "@/lib/validators/auth";
import type { PublicSignupRole } from "@/types/database";

export default function RegisterPage() {
  return (
    <Suspense>
      <Registration />
    </Suspense>
  );
}
function Registration() {
  const params = useSearchParams();
  const { dict } = useI18n();
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  const roleOptions: ReadonlyArray<{
    value: PublicSignupRole;
    label: string;
    description: string;
    icon: typeof UtensilsCrossed;
  }> = [
    {
      value: "donor",
      label: dict.auth.roles.donor.label,
      description: dict.auth.roles.donor.description,
      icon: UtensilsCrossed,
    },
    {
      value: "recipient",
      label: dict.auth.roles.recipient.label,
      description: dict.auth.roles.recipient.description,
      icon: CheckCircle2,
    },
    {
      value: "courier",
      label: dict.auth.roles.courier.label,
      description: dict.auth.roles.courier.description,
      icon: Truck,
    },
  ];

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
      confirmPassword: "",
      role: params.get("role") === "donor" ? "donor" : "recipient",
      organizationType: params.get("role") === "donor" ? "restaurant" : "street_outreach",
      organizationName: "",
      phone: "",
      address: "",
      latitude: DEFAULT_SEARCH_COORDINATES.latitude,
      longitude: DEFAULT_SEARCH_COORDINATES.longitude,
      acceptTerms: false,
    },
  });

  const selectedRole = watch("role");
  const selectedOrgType = watch("organizationType");
  const watchedAddress = watch("address");
  const watchedLatitude = watch("latitude");
  const watchedLongitude = watch("longitude");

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
            latitude: values.latitude,
            longitude: values.longitude,
          },
        },
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      if (data.session && data.user) {
        // Belt-and-suspenders: persist PostGIS geography point directly if session is active immediately
        try {
          await supabase
            .from("profiles")
            .update({
              address: values.address,
              location: `SRID=4326;POINT(${values.longitude} ${values.latitude})`,
            })
            .eq("id", data.user.id);
        } catch {
          // Non-fatal: handle_new_user() trigger also populates location from user metadata.
        }

        window.location.replace("/dashboard");
        return;
      }

      setConfirmationSent(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : dict.auth.connectErrorRegister);
    }
  }

  return (
    <div className="min-h-svh w-full max-w-full overflow-x-clip bg-canvas px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto w-full min-w-0 max-w-xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{dict.auth.backToFeed}</span>
          </Link>
          <div className="flex items-center gap-2.5">
            <LanguageToggle />
            <Link href="/" className="hidden sm:inline-flex lg:hidden">
              <PanganRescueLogo size="sm" />
            </Link>
          </div>
        </div>

        <Card className="pr-auth-form min-w-0">
          <CardHeader>
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-brand/20 bg-brand-mint px-2.5 py-0.5 text-xs font-semibold text-brand">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {dict.auth.registerBadge}
            </div>
            <h1>{dict.auth.registerTitle}</h1>
            <CardDescription>{dict.auth.registerSubtitle}</CardDescription>
          </CardHeader>

          <CardContent>
            {confirmationSent ? (
              <div className="space-y-4 rounded-lg border border-brand/30 bg-brand-mint p-5">
                <h2 className="text-base font-semibold text-brand">{dict.auth.confirmSentTitle}</h2>
                <p className="text-sm leading-relaxed text-ink-secondary">
                  {dict.auth.confirmSentDesc}
                </p>
                <Button asChild>
                  <Link href="/login">{dict.auth.proceedToLogin}</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-5" noValidate>
                {serverError ? (
                  <div
                    className="rounded-md border border-status-critical/40 bg-status-criticalTint px-3 py-2.5 text-sm text-status-criticalInk"
                    role="alert"
                  >
                    {serverError}
                  </div>
                ) : null}

                {/* Role Selection */}
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-ink-primary">
                    {dict.auth.roleLegend}
                  </legend>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {roleOptions.map((option) => {
                      const Icon = option.icon;
                      const active = selectedRole === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          aria-pressed={active}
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
                            "flex min-h-[44px] flex-col items-start rounded-lg border p-3 text-left transition-colors",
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
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="fullName">{dict.auth.fullNameLabel}</Label>
                    <Input
                      id="fullName"
                      placeholder={dict.auth.fullNamePlaceholder}
                      {...register("fullName")}
                    />
                    {errors.fullName ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.fullName.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="organizationType">{dict.auth.orgTypeLabel}</Label>
                    <select
                      id="organizationType"
                      className="flex h-11 min-h-[44px] w-full rounded-md border border-border bg-surface px-3 py-2 text-sm text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      {...register("organizationType")}
                    >
                      {ORGANIZATION_TYPES.map((type) => (
                        <option key={type} value={type}>
                          {dict.common.orgTypes[type]}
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
                    <Label htmlFor="organizationName">{dict.auth.orgNameLabel}</Label>
                    <Input
                      id="organizationName"
                      placeholder={dict.auth.orgNamePlaceholder}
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
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="email">{dict.auth.registerEmailLabel}</Label>
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder={dict.auth.registerEmailPlaceholder}
                      {...register("email")}
                    />
                    {errors.email ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.email.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="phone">{dict.auth.phoneLabel}</Label>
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

                {/* Operational Address + Map Pin Picker + Geocoding Autocomplete */}
                <div className="space-y-1.5">
                  <Label htmlFor="address">{dict.auth.addressLabel}</Label>
                  <p className="text-xs text-ink-secondary">{dict.auth.pinPicker.searchHint}</p>
                  <LocationPinPicker
                    id="address"
                    address={watchedAddress}
                    latitude={watchedLatitude}
                    longitude={watchedLongitude}
                    onAddressChange={(nextAddress) =>
                      setValue("address", nextAddress, { shouldValidate: true, shouldDirty: true })
                    }
                    onCoordinatesChange={(lat, lng) => {
                      setValue("latitude", lat, { shouldValidate: true, shouldDirty: true });
                      setValue("longitude", lng, { shouldValidate: true, shouldDirty: true });
                    }}
                    errorMessage={
                      errors.address?.message ??
                      errors.latitude?.message ??
                      errors.longitude?.message
                    }
                  />
                </div>

                {/* Password + Confirm Password */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="password">{dict.auth.passwordLabel}</Label>
                    <Input
                      id="password"
                      type="password"
                      autoComplete="new-password"
                      placeholder={dict.auth.passwordPlaceholder}
                      {...register("password")}
                    />
                    {errors.password ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.password.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="min-w-0 space-y-1.5">
                    <Label htmlFor="confirmPassword">
                      {dict.auth.registerConfirmPasswordLabel}
                    </Label>
                    <Input
                      id="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      placeholder={dict.auth.registerConfirmPasswordPlaceholder}
                      {...register("confirmPassword")}
                    />
                    {errors.confirmPassword ? (
                      <p className="text-xs font-medium text-status-critical">
                        {errors.confirmPassword.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Terms & Conditions Consent Checkbox */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="acceptTerms"
                    className="flex min-h-[44px] cursor-pointer items-start gap-3 rounded-lg border border-border bg-subtle/50 p-3 text-xs leading-relaxed text-ink-secondary transition-colors hover:border-brand/50"
                  >
                    <input
                      id="acceptTerms"
                      type="checkbox"
                      className="mt-0.5 h-4 w-4 shrink-0 rounded-sm border-border accent-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      {...register("acceptTerms")}
                    />
                    <span>
                      {dict.auth.acceptTermsPrefix}{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-brand hover:underline"
                      >
                        {dict.auth.termsLink}
                      </Link>{" "}
                      {dict.auth.acceptTermsAnd}{" "}
                      <Link
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-brand hover:underline"
                      >
                        {dict.auth.privacyLink}
                      </Link>{" "}
                      {dict.auth.acceptTermsSuffix}
                    </span>
                  </label>
                  {errors.acceptTerms ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.acceptTerms.message}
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
                      {dict.auth.creatingAccount}
                    </>
                  ) : (
                    dict.auth.createAccountBtn
                  )}
                </Button>
              </form>
            )}

            <p className="mt-5 border-t border-border pt-4 text-center text-sm text-ink-secondary">
              {dict.auth.alreadyRegisteredPrompt}{" "}
              <Link href="/login" className="font-semibold text-brand hover:underline">
                {dict.auth.signInLink}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
