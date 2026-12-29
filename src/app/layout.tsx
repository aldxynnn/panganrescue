import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import { AppProviders } from "@/components/providers/app-providers";
import { getServerLocale } from "@/lib/i18n/server";
import "./globals.css";
import "./design.css";

const plusJakartaSans = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  weight: "200 800",
  variable: "--font-jakarta",
  display: "swap",
});

const newsreader = localFont({
  src: [
    { path: "./fonts/newsreader-latin.woff2", weight: "500 600", style: "normal" },
    { path: "./fonts/newsreader-latin-italic.woff2", weight: "500 600", style: "italic" },
  ],
  adjustFontFallback: "Times New Roman",
  variable: "--font-editorial",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "PanganRescue — Setiap porsi punya tujuan",
    template: "%s | PanganRescue",
  },
  description:
    "Salurkan makanan berlebih dari dapur ke komunitas terdekat dan pantau sampai diterima.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "PanganRescue",
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F5" },
    { media: "(prefers-color-scheme: dark)", color: "#102119" },
  ],
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const initialLocale = await getServerLocale();

  return (
    <html
      lang={initialLocale}
      className={`${plusJakartaSans.variable} ${newsreader.variable}`}
      suppressHydrationWarning
    >
      <body
        id="top"
        className="min-h-svh overflow-x-clip bg-canvas font-sans text-ink-primary antialiased"
      >
        <AppProviders initialLocale={initialLocale}>{children}</AppProviders>
      </body>
    </html>
  );
}
