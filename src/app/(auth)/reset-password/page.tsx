"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  KeyRound,
  Loader2,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { resetPasswordSchema, type ResetPasswordInput } from "@/lib/validators/auth";

function ResetPasswordContent() {
  const { dict } = useI18n();
  const searchParams = useSearchParams();
  const codeParam = searchParams.get("code");
  const expiredParam = searchParams.get("error") === "expired";

  const [sessionState, setSessionState] = useState<"checking" | "ready" | "invalid">(
    expiredParam ? "invalid" : "checking",
  );
  const [serverError, setServerError] = useState<string | null>(null);
  const [updated, setUpdated] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordInput>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: {
      password: "",
      confirmPassword: "",
    },
  });

  useEffect(() => {
    if (expiredParam) {
      setSessionState("invalid");
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | null = null;

    void (async () => {
      try {
        const supabase = createBrowserSupabaseClient();

        const {
          data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
          if (cancelled) return;
          if (event === "PASSWORD_RECOVERY" || (event === "SIGNED_IN" && session)) {
            setSessionState("ready");
          }
        });
        unsubscribe = () => subscription.unsubscribe();

        if (codeParam) {
          const { error } = await supabase.auth.exchangeCodeForSession(codeParam);
          if (!cancelled) {
            setSessionState(error ? "invalid" : "ready");
          }
          return;
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!cancelled) {
          setSessionState(session ? "ready" : "invalid");
        }
      } catch {
        if (!cancelled) {
          setSessionState("invalid");
        }
      }
    })();

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [codeParam, expiredParam]);

  async function onSubmit(values: ResetPasswordInput) {
    setServerError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.updateUser({
        password: values.password,
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      setUpdated(true);
    } catch (err) {
      setServerError(err instanceof Error ? err.message : dict.auth.resetConnectError);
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
              {dict.auth.resetBadge}
            </div>
            <CardTitle className="text-xl">{dict.auth.resetTitle}</CardTitle>
            <CardDescription>{dict.auth.resetSubtitle}</CardDescription>
          </CardHeader>

          <CardContent>
            {updated ? (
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
                      {dict.auth.resetSuccessTitle}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {dict.auth.resetSuccessDesc}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button asChild className="flex-1">
                    <Link href="/dashboard">{dict.auth.resetProceedDashboard}</Link>
                  </Button>
                  <Button asChild variant="outline" className="flex-1">
                    <Link href="/login">{dict.auth.resetProceedLogin}</Link>
                  </Button>
                </div>
              </div>
            ) : sessionState === "checking" ? (
              <div
                role="status"
                className="flex items-center justify-center gap-2 py-8 text-sm text-ink-secondary"
              >
                <Loader2 className="h-4 w-4 animate-spin text-brand" strokeWidth={1.75} />
                <span>{dict.auth.resetCheckingSession}</span>
              </div>
            ) : sessionState === "invalid" ? (
              <div
                role="alert"
                className="space-y-4 rounded-lg border border-status-urgent/40 bg-status-urgentTint p-5"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="mt-0.5 h-5 w-5 shrink-0 text-status-urgentInk"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <h2 className="text-base font-semibold text-ink-primary">
                      {dict.auth.resetInvalidTitle}
                    </h2>
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {dict.auth.resetInvalidDesc}
                    </p>
                  </div>
                </div>
                <Button asChild className="w-full">
                  <Link href="/forgot-password">{dict.auth.resetRequestNewLink}</Link>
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
                  <Label htmlFor="password">{dict.auth.newPasswordLabel}</Label>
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

                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">{dict.auth.confirmPasswordLabel}</Label>
                  <Input
                    id="confirmPassword"
                    type="password"
                    autoComplete="new-password"
                    placeholder={dict.auth.confirmPasswordPlaceholder}
                    {...register("confirmPassword")}
                  />
                  {errors.confirmPassword ? (
                    <p className="text-xs font-medium text-status-critical">
                      {errors.confirmPassword.message}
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
                      {dict.auth.resetUpdating}
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                      {dict.auth.resetSubmitBtn}
                    </>
                  )}
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ResetPasswordFallback() {
  const { dict } = useI18n();
  return (
    <div className="flex min-h-svh items-center justify-center bg-canvas text-sm text-ink-secondary">
      {dict.auth.resetCheckingSession}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordFallback />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
