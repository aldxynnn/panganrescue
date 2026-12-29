"use client";

import { ArrowUp } from "lucide-react";
import Link from "next/link";
import { PanganRescueLogo } from "@/components/features/brand/pangan-rescue-logo";
import { useI18n } from "@/lib/i18n/i18n-provider";

export function PublicFooter() {
  const { dict } = useI18n();
  const { footer } = dict;
  const groups = [
    {
      title: footer.explore,
      links: [
        ["/rescue", dict.nav.liveMap],
        ["/#cara-kerja", footer.howItWorks],
        ["/impact", footer.impact],
      ],
    },
    {
      title: footer.help,
      links: [
        ["/forgot-password", footer.recover],
        ["/privacy", footer.privacyPolicy],
        ["/privacy#terms", footer.termsOfUse],
      ],
    },
  ] as const;
  return (
    <footer data-testid="public-footer" className="pr-footer pr-inverse mt-auto w-full">
      <div className="mx-auto w-[var(--page)]">
        <div className="grid grid-cols-2 gap-x-5 gap-y-8 py-10 md:grid-cols-[2fr_1fr_1fr] md:py-14">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="inline-flex min-h-11 items-center text-ink-primary">
              <PanganRescueLogo />
            </Link>
            <p className="mt-3 max-w-xs text-sm leading-relaxed">{footer.mission}</p>
          </div>
          {groups.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <h2 className="mb-2 font-display text-2xl font-semibold tracking-tight text-ink-primary">
                {title}
              </h2>
              <ul>
                {links.map(([href, label]) => (
                  <li key={href}>
                    <Link
                      className="inline-flex min-h-11 items-center text-sm hover:underline"
                      href={href}
                    >
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-x-3 border-t border-border py-3 text-xs">
          <span>© {new Date().getFullYear()} PanganRescue</span>
          <a href="#top" className="inline-flex min-h-11 items-center gap-1.5 font-semibold">
            {footer.backToTop} <ArrowUp size={16} aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
