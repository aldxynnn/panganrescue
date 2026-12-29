"use client";

import { useI18n } from "@/lib/i18n/i18n-provider";
import { cn } from "@/lib/utils";

export function LanguageToggle({ className }: { className?: string }) {
  const { locale, setLocale, dict } = useI18n();

  return (
    <div
      role="group"
      aria-label={dict.nav.languageToggleAria}
      data-testid="language-toggle"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full border border-border bg-subtle p-0.5",
        className,
      )}
    >
      <button
        type="button"
        data-testid="lang-id"
        aria-pressed={locale === "id"}
        onClick={() => setLocale("id")}
        className={cn(
          "inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full px-2 font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
          locale === "id"
            ? "bg-brand text-brand-foreground"
            : "text-ink-secondary hover:text-ink-primary",
        )}
      >
        ID
      </button>
      <button
        type="button"
        data-testid="lang-en"
        aria-pressed={locale === "en"}
        onClick={() => setLocale("en")}
        className={cn(
          "inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-full px-2 font-mono text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
          locale === "en"
            ? "bg-brand text-brand-foreground"
            : "text-ink-secondary hover:text-ink-primary",
        )}
      >
        EN
      </button>
    </div>
  );
}
