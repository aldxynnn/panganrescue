"use client";

import { ArrowUpRight, BookOpen, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { useI18n } from "@/lib/i18n/i18n-provider";

const GITHUB_REPO_URL = "https://github.com/aldxynnn/panganrescue";

export function PublicFooter() {
  const { locale, dict } = useI18n();

  return (
    <footer
      data-testid="public-footer"
      className="mt-auto w-full max-w-full border-t border-border bg-surface text-ink-secondary"
    >
      <div className="mx-auto w-full min-w-0 max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 md:grid-cols-12">
          {/* Brand & Mission */}
          <div className="min-w-0 space-y-3 md:col-span-5">
            <Link href="/" className="inline-flex">
              <PanganRescueLogo size="sm" showTag tagLabel={dict.common.corridorTag} />
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-ink-secondary">
              {dict.footer.mission}
            </p>
            <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-subtle px-2.5 py-1 font-mono text-xs font-medium text-ink-primary">
              <ShieldCheck
                className="h-3.5 w-3.5 text-brand"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{dict.footer.corridorBadge}</span>
            </div>
          </div>

          {/* Quick Navigation */}
          <nav aria-label={dict.footer.quickNavAria} className="min-w-0 space-y-2.5 md:col-span-2">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
              {dict.footer.quickNavTitle}
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link href="/" className="transition-colors hover:text-brand hover:underline">
                  {dict.footer.home}
                </Link>
              </li>
              <li>
                <Link href="/rescue" className="transition-colors hover:text-brand hover:underline">
                  {dict.nav.liveMap}
                </Link>
              </li>
              <li>
                <Link href="/impact" className="transition-colors hover:text-brand hover:underline">
                  {dict.nav.liveImpact}
                </Link>
              </li>
              <li>
                <Link
                  href="/engineering"
                  className="transition-colors hover:text-brand hover:underline"
                >
                  {dict.nav.engineering}
                </Link>
              </li>
              <li>
                <Link href="/login" className="transition-colors hover:text-brand hover:underline">
                  {dict.nav.signIn}
                </Link>
              </li>
              <li>
                <Link
                  href="/register"
                  className="transition-colors hover:text-brand hover:underline"
                >
                  {dict.nav.joinDispatch}
                </Link>
              </li>
            </ul>
          </nav>

          {/* Documentation & GitHub Repository */}
          <div className="min-w-0 space-y-2.5 md:col-span-3">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
              {dict.footer.docsTitle}
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <a
                  href={GITHUB_REPO_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-brand hover:underline"
                >
                  <span>{dict.footer.githubRepo}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a
                  href={`${GITHUB_REPO_URL}/blob/main/ARCHITECTURE.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-brand hover:underline"
                >
                  <BookOpen
                    className="h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{dict.footer.architectureDoc}</span>
                </a>
              </li>
              <li>
                <a
                  href={`${GITHUB_REPO_URL}/blob/main/DESIGN.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-brand hover:underline"
                >
                  <span>{dict.footer.designSystemDoc}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
              </li>
              <li>
                <a
                  href={`${GITHUB_REPO_URL}/blob/main/SECURITY.md`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 transition-colors hover:text-brand hover:underline"
                >
                  <span>{dict.footer.securityDoc}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                </a>
              </li>
            </ul>
          </div>

          {/* Privacy & Governance */}
          <div className="min-w-0 space-y-2.5 md:col-span-2">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-ink-primary">
              {dict.footer.legalTitle}
            </h2>
            <ul className="space-y-2 text-sm">
              <li>
                <Link
                  href="/privacy"
                  className="transition-colors hover:text-brand hover:underline"
                >
                  {dict.footer.privacyPolicy}
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy#terms"
                  className="transition-colors hover:text-brand hover:underline"
                >
                  {dict.footer.termsOfUse}
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-6 text-xs text-ink-secondary">
          <p>{dict.footer.copyright}</p>
          <p className="font-mono text-xs">
            {locale === "id"
              ? "Akses Terbuka · Laporan Publik Tanpa Data Pribadi"
              : "Open Access · Zero-PII Public Reporting"}
          </p>
        </div>
      </div>
    </footer>
  );
}
