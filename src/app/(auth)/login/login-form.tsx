"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  HeartHandshake,
  Loader2,
  ShieldCheck,
  Truck,
  CirclePlay,
  UserCheck,
  UtensilsCrossed,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { LanguageToggle } from "@/components/features/layout/language-toggle";
import { ThemeToggle } from "@/components/features/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/i18n-provider";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { loginSchema, type LoginInput } from "@/lib/validators/auth";

const DEMO_ACCOUNTS = [
  {
    role: "donor",
    email: "kitchen@aryadutamenteng.example.id",
    icon: UtensilsCrossed,
  },
  {
    role: "recipient",
    email: "koordinator@nasimalamjakarta.example.id",
    icon: HeartHandshake,
  },
  {
    role: "courier",
    email: "rizky.courier@panganrescue.example.id",
    icon: Truck,
  },
  {
    role: "admin",
    email: "ops.admin@panganrescue.example.id",
    icon: ShieldCheck,
  },
] as const;

type DemoRoleKey = (typeof DEMO_ACCOUNTS)[number]["role"];

function LoginFormContent({ demoPassword }: { demoPassword: string }) {
  const { dict, locale } = useI18n();
  const searchParams = useSearchParams();
  const setupRequired = searchParams.get("setup") === "required";
  const [serverError, setServerError] = useState<string | null>(null);
  const [demoPanelOpen, setDemoPanelOpen] = useState(true);
  const [selectedDemoRole, setSelectedDemoRole] = useState<DemoRoleKey | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  function applyDemoAccount(role: DemoRoleKey, email: string) {
    setServerError(null);
    setSelectedDemoRole(role);
    setValue("email", email, { shouldValidate: true, shouldDirty: true });
    setValue("password", demoPassword, { shouldValidate: true, shouldDirty: true });
  }

  async function onSubmit(values: LoginInput) {
    setServerError(null);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) {
        setServerError(error.message);
        return;
      }

      const listing = searchParams.get("listing");
      const query = new URLSearchParams({
        listing: listing ?? "",
        city: searchParams.get("city") ?? "",
        radius: searchParams.get("radius") ?? "",
      });
      window.location.replace(listing ? "/dashboard/rescue?" + query : "/dashboard");
    } catch (err) {
      setServerError(err instanceof Error ? err.message : dict.auth.connectErrorLogin);
    }
  }

  return (
    <div className="min-h-svh w-full max-w-full overflow-x-clip bg-canvas px-4 py-8 sm:px-6 sm:py-10">
      <main className="mx-auto w-full min-w-0 max-w-md space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-medium text-ink-secondary hover:text-ink-primary"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span>{dict.auth.backToFeed}</span>
          </Link>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <LanguageToggle />
            <Link href="/" className="hidden sm:inline-flex lg:hidden">
              <PanganRescueLogo size="sm" />
            </Link>
          </div>
        </div>

        {setupRequired ? (
          <Card className="border-status-urgent/40 bg-status-urgentTint" role="status">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-status-urgentInk"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="min-w-0 text-xs leading-relaxed text-ink-primary">
                <p className="font-semibold">{dict.auth.setupTitle}</p>
                <p className="mt-1 break-words text-ink-secondary">{dict.auth.setupDescription}</p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card className="pr-auth-form min-w-0">
          <CardHeader>
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand">
              {dict.auth.loginBadge}
            </p>
            <h1 className="mt-1 font-display text-2xl font-semibold leading-tight tracking-tight text-ink-primary">
              {dict.auth.loginTitle}
            </h1>
            <CardDescription>{dict.auth.loginSubtitle}</CardDescription>
          </CardHeader>

          <CardContent>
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
                  <p className="text-xs font-medium text-status-critical">{errors.email.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="password">{dict.auth.passwordLabel}</Label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-semibold text-brand hover:underline"
                  >
                    {dict.auth.forgotPasswordLink}
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder={dict.auth.passwordPlaceholder}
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
                    {dict.auth.verifyingSession}
                  </>
                ) : (
                  dict.auth.signInBtn
                )}
              </Button>
            </form>
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link href="/coba" prefetch={false}>
                <CirclePlay size={18} aria-hidden />
                {locale === "id" ? "Coba tanpa daftar" : "Try without signing up"}
              </Link>
            </Button>

            <p className="mt-5 border-t border-border pt-4 text-center text-sm text-ink-secondary">
              {dict.auth.newPartnerPrompt}{" "}
              <Link href="/register" className="font-semibold text-brand hover:underline">
                {dict.auth.registerLink}
              </Link>
            </p>
          </CardContent>
        </Card>

        {demoPassword ? (
          <section
            aria-label={dict.auth.demoPanelTitle}
            className="min-w-0 overflow-hidden rounded-lg border border-border bg-subtle/50"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <UserCheck
                  className="h-4 w-4 shrink-0 text-brand-terracotta"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate text-sm font-semibold text-ink-primary">
                  {dict.auth.demoPanelTitle}
                </span>
              </div>
              <button
                type="button"
                aria-expanded={demoPanelOpen}
                onClick={() => setDemoPanelOpen((prev) => !prev)}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink-primary"
              >
                <span>{demoPanelOpen ? dict.auth.demoPanelHide : dict.auth.demoPanelShow}</span>
                {demoPanelOpen ? (
                  <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                )}
              </button>
            </div>

            {demoPanelOpen ? (
              <div className="space-y-3 border-t border-border p-4">
                <p className="text-xs leading-relaxed text-ink-secondary">
                  {dict.auth.demoPanelSubtitle}
                </p>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {DEMO_ACCOUNTS.map((account) => {
                    const Icon = account.icon;
                    const meta = dict.auth.demoRoles[account.role];
                    const active = selectedDemoRole === account.role;

                    return (
                      <button
                        key={account.role}
                        type="button"
                        data-testid={`demo-account-${account.role}`}
                        onClick={() => applyDemoAccount(account.role, account.email)}
                        className={cn(
                          "flex min-h-[56px] min-w-0 items-start gap-2.5 rounded-md border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
                          active
                            ? "border-brand bg-brand-mint/70"
                            : "border-border bg-surface hover:border-brand/50 hover:bg-subtle",
                        )}
                      >
                        <Icon
                          className={cn(
                            "mt-0.5 h-4 w-4 shrink-0",
                            active ? "text-brand" : "text-ink-secondary",
                          )}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-semibold text-ink-primary">
                            {meta.title}
                          </span>
                          <span className="mt-0.5 block text-xs leading-snug text-ink-secondary">
                            {meta.subtitle}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>

                {selectedDemoRole ? (
                  <div
                    role="status"
                    className="flex items-center gap-2 rounded-md border border-brand/25 bg-brand-mint px-3 py-2 text-xs font-medium text-brand"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{dict.auth.demoPrefilledNotice}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}

function LoginFallback() {
  const { dict } = useI18n();
  return (
    <div className="flex min-h-svh items-center justify-center bg-canvas text-sm text-ink-secondary">
      {dict.auth.loadingLogin}
    </div>
  );
}

export function LoginForm({ demoPassword }: { demoPassword: string }) {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginFormContent demoPassword={demoPassword} />
    </Suspense>
  );
}
