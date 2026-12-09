import { calculateCo2SavedKg, summarizeImpactEvents } from "@/lib/domain/impact";
import type { Locale } from "@/lib/i18n/types";

export interface EsgSourceListing {
  id: string;
  title: string;
  food_category: string;
  quantity_portions: number;
  weight_kg: number;
  updated_at?: string;
  created_at?: string;
  effective_status?: string;
  status?: string;
  donor?: {
    organization_name: string | null;
    full_name: string;
  } | null;
  active_claim?: {
    handover_code: string;
    claimed_portions: number;
    status: string;
    delivered_at?: string | null;
  } | null;
}

export interface EsgTransactionItem {
  listingId: string;
  title: string;
  foodCategory: string;
  handoverCode: string;
  portions: number;
  weightKg: number;
  co2SavedKg: number;
  deliveredAt: string;
}

export interface EsgCertificatePayload {
  certificateId: string;
  scope: "single" | "summary";
  issuerName: "PanganRescue";
  donorOrganization: string;
  donorCoordinator: string | null;
  issuedAt: string;
  totalWeightKg: number;
  totalPortions: number;
  totalCo2SavedKg: number;
  totalRescues: number;
  transactions: EsgTransactionItem[];
  locale: Locale;
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Mirrors the exact rescued weight calculation in `confirm_claim_delivery` SQL RPC.
 */
export function computeRescuedWeightKg(
  totalWeightKg: number,
  totalPortions: number,
  claimedPortions: number,
): number {
  if (!Number.isFinite(totalWeightKg) || totalWeightKg <= 0) {
    return 0.01;
  }
  const safeTotalPortions = Math.max(1, Math.round(totalPortions));
  const safeClaimedPortions = Math.max(1, Math.round(claimedPortions));
  const raw = (totalWeightKg * safeClaimedPortions) / safeTotalPortions;
  return roundTwoDecimals(Math.max(0.01, raw));
}

function computeDeterministicHex6(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).toUpperCase().padStart(8, "0").slice(0, 6);
}

export function generateEsgCertificateId(params: {
  scope: "single" | "summary";
  seed: string;
  issuedAt?: Date;
}): string {
  const date = params.issuedAt ?? new Date();
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  const tag = params.scope === "single" ? "TX" : "SUM";
  const suffix = computeDeterministicHex6(`${params.scope}:${params.seed}:${ymd}`);
  return `PR-ESG-${tag}-${ymd}-${suffix}`;
}

function toEsgTransaction(listing: EsgSourceListing, fallbackDateIso: string): EsgTransactionItem {
  const claimedPortions =
    listing.active_claim && listing.active_claim.claimed_portions > 0
      ? listing.active_claim.claimed_portions
      : listing.quantity_portions;

  const rescuedWeightKg = computeRescuedWeightKg(
    Number(listing.weight_kg),
    listing.quantity_portions,
    claimedPortions,
  );
  const co2SavedKg = calculateCo2SavedKg(rescuedWeightKg, listing.food_category);
  const rawCode = listing.active_claim?.handover_code?.trim();
  const handoverCode =
    rawCode && rawCode.length > 0
      ? rawCode.toUpperCase()
      : `PR-${listing.id.replace(/-/g, "").slice(0, 6).toUpperCase()}`;

  const deliveredAt =
    listing.active_claim?.delivered_at ??
    listing.updated_at ??
    listing.created_at ??
    fallbackDateIso;

  return {
    listingId: listing.id,
    title: listing.title,
    foodCategory: listing.food_category,
    handoverCode,
    portions: claimedPortions,
    weightKg: rescuedWeightKg,
    co2SavedKg,
    deliveredAt,
  };
}

export function buildSingleListingEsgData(params: {
  listing: EsgSourceListing;
  donorOrganization?: string | null;
  donorCoordinator?: string | null;
  locale?: Locale;
  issuedAt?: Date;
}): EsgCertificatePayload {
  const issuedAt = params.issuedAt ?? new Date();
  const issuedAtIso = issuedAt.toISOString();
  const locale: Locale = params.locale === "en" ? "en" : "id";
  const tx = toEsgTransaction(params.listing, issuedAtIso);
  const summary = summarizeImpactEvents([
    {
      weight_kg: tx.weightKg,
      portions: tx.portions,
      co2_saved_kg: tx.co2SavedKg,
    },
  ]);

  const donorOrganization =
    params.donorOrganization?.trim() ||
    params.listing.donor?.organization_name?.trim() ||
    params.listing.donor?.full_name?.trim() ||
    (locale === "en" ? "Verified Donor Partner" : "Mitra Donatur Terverifikasi");

  return {
    certificateId: generateEsgCertificateId({
      scope: "single",
      seed: `${params.listing.id}:${tx.handoverCode}`,
      issuedAt,
    }),
    scope: "single",
    issuerName: "PanganRescue",
    donorOrganization,
    donorCoordinator: params.donorCoordinator?.trim() || params.listing.donor?.full_name || null,
    issuedAt: issuedAtIso,
    totalWeightKg: summary.totalWeightKg,
    totalPortions: summary.totalPortions,
    totalCo2SavedKg: summary.totalCo2SavedKg,
    totalRescues: summary.rescueCount,
    transactions: [tx],
    locale,
  };
}

export function buildSummaryEsgData(params: {
  listings: readonly EsgSourceListing[];
  donorOrganization?: string | null;
  donorCoordinator?: string | null;
  locale?: Locale;
  issuedAt?: Date;
}): EsgCertificatePayload {
  const issuedAt = params.issuedAt ?? new Date();
  const issuedAtIso = issuedAt.toISOString();
  const locale: Locale = params.locale === "en" ? "en" : "id";

  const deliveredListings = params.listings.filter((item) => {
    const status = item.effective_status ?? item.status;
    return status === undefined || status === "delivered";
  });

  const transactions = deliveredListings.map((item) => toEsgTransaction(item, issuedAtIso));
  const summary = summarizeImpactEvents(
    transactions.map((tx) => ({
      weight_kg: tx.weightKg,
      portions: tx.portions,
      co2_saved_kg: tx.co2SavedKg,
    })),
  );

  const firstDonor = deliveredListings[0]?.donor;
  const donorOrganization =
    params.donorOrganization?.trim() ||
    firstDonor?.organization_name?.trim() ||
    firstDonor?.full_name?.trim() ||
    (locale === "en" ? "Verified Donor Partner" : "Mitra Donatur Terverifikasi");

  const seed = transactions.map((tx) => tx.handoverCode).join(",") || donorOrganization;

  return {
    certificateId: generateEsgCertificateId({
      scope: "summary",
      seed,
      issuedAt,
    }),
    scope: "summary",
    issuerName: "PanganRescue",
    donorOrganization,
    donorCoordinator: params.donorCoordinator?.trim() || firstDonor?.full_name || null,
    issuedAt: issuedAtIso,
    totalWeightKg: summary.totalWeightKg,
    totalPortions: summary.totalPortions,
    totalCo2SavedKg: summary.totalCo2SavedKg,
    totalRescues: summary.rescueCount,
    transactions,
    locale,
  };
}

export function formatEsgPdfFilename(payload: EsgCertificatePayload): string {
  if (payload.scope === "single" && payload.transactions[0]?.handoverCode) {
    const safeCode = payload.transactions[0].handoverCode.replace(/[^A-Z0-9-]/gi, "");
    return `PanganRescue-ESG-${safeCode}.pdf`;
  }
  const datePart = payload.issuedAt.slice(0, 10);
  return `PanganRescue-ESG-Summary-${datePart}.pdf`;
}
