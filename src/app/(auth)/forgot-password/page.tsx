"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/lib/validators/auth";

export default function ForgotPasswordPage() {
  const { dict } = useI18n();
  const [serverError, setServerError] = useState<string | null>(null);
  const [sentEmail, setSentEmail] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: {
      email: "",
    },
  });

  async function onSubmit(values: ForgotPasswordInput) {
    setServerError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
      const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
        redirectTo,
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      setSentEmail(values.email);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : dict.auth.forgotConnectError);
    }
  }

  return (
    <div className="min-h-svh w-full max-w-full overflow-x-clip bg-canvas px-4 py-8 sm:px-6 sm:py-10">
      <div className="mx-auto w-full min-w-0 max-w-md space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{dict.auth.forgotBackToLogin}</span>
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
              <KeyRound className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {dict.auth.forgotBadge}
            </div>
            <CardTitle className="text-xl">{dict.auth.forgotTitle}</CardTitle>
            <CardDescription>{dict.auth.forgotSubtitle}</CardDescription>
          </CardHeader>

          <CardContent>
            {sentEmail ? (
              <div
                role="status"
                className="space-y-4 rounded-lg border border-brand/30 bg-brand-mint p-5"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className="mt-0.5 h-5 w-5 shrink-0 text-brand"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-base font-semibold text-brand">
                      {dict.auth.forgotSentTitle}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {dict.auth.forgotSentDesc}
                    </p>
                    <p className="font-mono text-xs font-medium text-ink-primary">{sentEmail}</p>
                  </div>
                </div>
                <Button asChild className="w-full">
                  <Link href="/login">{dict.auth.forgotBackToLogin}</Link>
                </Button>
              </div>
            ) : (
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
                {serverError ? (
                  <div
                    className="rounded-md border border-status-critical/40 bg-status-criticalTint px-3 py-2.5 text-sm text-status-criticalInk"
                    role="alert"
                  >
                    {serverError}
                  </div>
                ) : null}

                <div className="space-y-1.5">
                  <Label htmlFor="email">{dict.auth.emailLabel}</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder={dict.auth.emailPlaceholder}
                    {...register("email")}
                  />
                  {errors.email ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.email.message}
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
                      {dict.auth.forgotSending}
                    </>
                  ) : (
                    <>
                      <Mail className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      {dict.auth.forgotSubmitBtn}
                    </>
                  )}
                </Button>
              </form>
            )}

            <p className="mt-5 border-t border-border pt-4 text-center text-sm text-ink-secondary">
              <Link href="/login" className="font-semibold text-brand hover:underline">
                {dict.auth.forgotBackToLogin}
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
