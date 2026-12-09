import type { Locale } from "@/lib/i18n/types";

export interface WhatsAppCoordinationParams {
  handoverCode?: string | null;
  trackingFallbackRef?: string | null;
  foodTitle: string;
  pickupAddress: string;
  safeUntil: string;
  latitude?: number | null;
  longitude?: number | null;
  portions?: number | null;
  counterpartyName?: string | null;
  locale?: Locale;
}

/**
 * Normalizes Indonesian mobile/WhatsApp phone numbers into international wa.me digits:
 * - Strips all non-digit characters (spaces, hyphens, +, parentheses)
 * - `08...` -> `628...`
 * - `8...` (9–13 digits) -> `628...`
 * - `6208...` -> `628...`
 * - `0062...` -> `62...`
 * Returns null if the resulting number is empty or outside plausible E.164 digit length (8–15).
 */
export function normalizeIndonesianPhone(phone: string | null | undefined): string | null {
  if (!phone) {
    return null;
  }

  let digits = phone.replace(/\D/g, "");
  if (!digits) {
    return null;
  }

  if (digits.startsWith("0062")) {
    digits = digits.slice(2);
  }

  if (digits.startsWith("6208")) {
    digits = `62${digits.slice(3)}`;
  } else if (digits.startsWith("08")) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith("0") && digits.length >= 9 && digits.length <= 14) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith("8") && digits.length >= 9 && digits.length <= 13) {
    digits = `62${digits}`;
  }

  if (digits.length < 8 || digits.length > 15) {
    return null;
  }

  return digits;
}

/**
 * Builds a Google Maps navigation link using exact coordinates when available,
 * or falls back cleanly to the pickup address text.
 */
export function buildGoogleMapsDirectionsUrl(
  latitude?: number | null,
  longitude?: number | null,
  fallbackAddress?: string | null,
): string {
  if (
    typeof latitude === "number" &&
    typeof longitude === "number" &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude)
  ) {
    const lat = Number(latitude.toFixed(6));
    const lng = Number(longitude.toFixed(6));
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }

  const trimmedAddress = fallbackAddress?.trim();
  if (trimmedAddress) {
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(trimmedAddress)}`;
  }

  return "https://www.google.com/maps";
}

function formatSafeDeadlineForMessage(safeUntilIso: string, locale: Locale): string {
  const ms = Date.parse(safeUntilIso);
  if (Number.isNaN(ms)) {
    return safeUntilIso;
  }
  return (
    new Intl.DateTimeFormat(locale === "en" ? "en-US" : "id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Jakarta",
    }).format(new Date(ms)) + " WIB"
  );
}

/**
 * Generates an operational WhatsApp coordination message containing tracking code (PR-XXXXXX),
 * food title, pickup address, safe consumption deadline, and Google Maps directions link.
 */
export function buildWhatsAppCoordinationMessage(params: WhatsAppCoordinationParams): string {
  const locale: Locale = params.locale === "en" ? "en" : "id";
  const cleanCode = params.handoverCode?.trim();
  const trackingCode =
    cleanCode && cleanCode.length > 0
      ? cleanCode
      : params.trackingFallbackRef?.trim() ||
        (locale === "en" ? "Confirmed at pickup" : "Dikonfirmasi saat ambil");
  const mapsUrl = buildGoogleMapsDirectionsUrl(
    params.latitude,
    params.longitude,
    params.pickupAddress,
  );
  const deadlineText = formatSafeDeadlineForMessage(params.safeUntil, locale);
  const greetingTarget = params.counterpartyName?.trim()
    ? ` ${params.counterpartyName.trim()}`
    : "";

  if (locale === "en") {
    const lines = [
      `Hello${greetingTarget}, PanganRescue handover coordination:`,
      `- Tracking Code: ${trackingCode}`,
      `- Food Surplus: ${params.foodTitle}${params.portions ? ` (${params.portions} portions)` : ""}`,
      `- Pickup Address: ${params.pickupAddress}`,
      `- Safe Until: ${deadlineText}`,
      `- Google Maps: ${mapsUrl}`,
    ];
    return lines.join("\n");
  }

  const lines = [
    `Halo${greetingTarget}, koordinasi penyelamatan pangan PanganRescue:`,
    `- Kode Pelacakan: ${trackingCode}`,
    `- Nama Makanan: ${params.foodTitle}${params.portions ? ` (${params.portions} porsi)` : ""}`,
    `- Alamat Pengambilan: ${params.pickupAddress}`,
    `- Batas Aman Konsumsi: ${deadlineText}`,
    `- Navigasi Google Maps: ${mapsUrl}`,
  ];
  return lines.join("\n");
}

/**
 * Builds the `https://wa.me/<normalized_phone>?text=...` URL.
 * When `allowPhoneFallback` is true and phone is missing/unparseable, falls back to `https://wa.me/?text=...`.
 */
export function buildWhatsAppCoordinationUrl(
  params: WhatsAppCoordinationParams & {
    phone?: string | null;
    allowPhoneFallback?: boolean;
  },
): string | null {
  const normalizedPhone = normalizeIndonesianPhone(params.phone);
  if (!normalizedPhone && !params.allowPhoneFallback) {
    return null;
  }

  const message = buildWhatsAppCoordinationMessage(params);
  const encodedText = encodeURIComponent(message);
  if (normalizedPhone) {
    return `https://wa.me/${normalizedPhone}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}
