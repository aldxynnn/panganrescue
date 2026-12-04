"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { AlertTriangle, ArrowLeft, Loader2, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { loginSchema, type LoginInput } from "@/lib/validators/auth";

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setupRequired = searchParams.get("setup") === "required";
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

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

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setServerError(
        err instanceof Error
          ? err.message
          : "Unable to connect to Supabase authentication service.",
      );
    }
  }

  return (
    <div className="min-h-screen bg-canvas px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-md space-y-6">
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

        {setupRequired ? (
          <Card className="border-status-urgent/40 bg-amber-50/60" role="status">
            <CardContent className="flex items-start gap-3 p-4">
              <AlertTriangle
                className="mt-0.5 h-4 w-4 shrink-0 text-status-urgent"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div className="text-xs leading-relaxed text-ink-primary">
                <p className="font-semibold">Supabase environment setup pending</p>
                <p className="mt-1 text-ink-secondary">
                  Configure <code className="font-mono">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                  <code className="font-mono">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in{" "}
                  <code className="font-mono">.env.local</code> before signing in to{" "}
                  <code className="font-mono">/dashboard</code>.
                </p>
              </div>
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <div className="mb-2 inline-flex w-fit items-center gap-1.5 rounded-full border border-brand/20 bg-brand-mint px-2.5 py-0.5 text-xs font-semibold text-brand">
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Operational Sign In
            </div>
            <CardTitle className="text-xl">Sign in to PanganRescue</CardTitle>
            <CardDescription>
              Access your donor listings, outreach claims, or courier handover queue.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              {serverError ? (
                <div
                  className="rounded-md border border-status-critical/40 bg-red-50 px-3 py-2.5 text-sm text-status-critical"
                  role="alert"
                >
                  {serverError}
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="email">Work or Coordinator Email</Label>
                <Input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder="koordinator@nasimalamjakarta.example.id"
                  {...register("email")}
                />
                {errors.email ? (
                  <p className="text-xs font-medium text-status-critical">{errors.email.message}</p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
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
                    Verifying session...
                  </>
                ) : (
                  "Sign In"
                )}
              </Button>
            </form>

            <p className="mt-5 border-t border-border pt-4 text-center text-sm text-ink-secondary">
              New partner or outreach volunteer?{" "}
              <Link href="/register" className="font-semibold text-brand hover:underline">
                Register an account
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-canvas text-sm text-ink-secondary">
          Loading sign-in form...
        </div>
      }
    >
      <LoginFormContent />
    </Suspense>
  );
}
