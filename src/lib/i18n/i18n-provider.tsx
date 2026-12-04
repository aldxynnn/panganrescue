"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { enDictionary } from "@/lib/i18n/dictionaries/en";
import { idDictionary } from "@/lib/i18n/dictionaries/id";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE_NAME,
  LOCALE_STORAGE_KEY,
  type Dictionary,
  type Locale,
} from "@/lib/i18n/types";

interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  dict: Dictionary;
}

const I18nContext = createContext<I18nContextValue>({
  locale: DEFAULT_LOCALE,
  setLocale: () => undefined,
  dict: idDictionary,
});

function persistLocalePreference(locale: Locale): void {
  if (typeof document !== "undefined") {
    document.cookie = `${LOCALE_COOKIE_NAME}=${locale}; path=/; max-age=31536000; SameSite=Lax`;
    document.documentElement.lang = locale;
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage restrictions in private browsing.
    }
  }
}

function hasLocaleCookie(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${LOCALE_COOKIE_NAME}=`));
}

export function I18nProvider({
  initialLocale,
  children,
}: {
  initialLocale: Locale;
  children: ReactNode;
}) {
  const router = useRouter();
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  // Post-hydration sync: if no cookie was set yet but localStorage holds a valid preference, apply it cleanly.
  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    document.documentElement.lang = locale;

    if (!hasLocaleCookie()) {
      try {
        const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
        if (isLocale(stored) && stored !== locale) {
          persistLocalePreference(stored);
          setLocaleState(stored);
          router.refresh();
          return;
        }
      } catch {
        // Ignore storage read error.
      }
      persistLocalePreference(locale);
    }
  }, [locale, router]);

  const setLocale = useCallback(
    (next: Locale) => {
      if (next === locale) {
        return;
      }
      persistLocalePreference(next);
      setLocaleState(next);
      router.refresh();
    },
    [locale, router],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      dict: locale === "en" ? enDictionary : idDictionary,
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export function interpolateMessage(
  template: string,
  values: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    if (Object.prototype.hasOwnProperty.call(values, key)) {
      return String(values[key]);
    }
    return match;
  });
}
