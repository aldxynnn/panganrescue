import { z } from "@/lib/zod";
import type { AllowedImageMimeType } from "@/lib/domain/upload";
import type { Locale } from "@/lib/i18n/types";
import { FOOD_CATEGORIES, STORAGE_TYPES, type FoodCategory } from "@/lib/validators/listing";
import type { StorageType } from "@/types/database";

export const AI_SAFE_WINDOW_HOURS = [2, 4, 6, 8] as const;
export type AiSafeWindowHours = (typeof AI_SAFE_WINDOW_HOURS)[number];

export const AI_CONFIDENCE_LEVELS = ["high", "medium", "low"] as const;
export type AiConfidence = (typeof AI_CONFIDENCE_LEVELS)[number];

export const aiFoodAnalysisSchema = z.object({
  title: z.string().trim().min(3).max(120),
  category: z.enum(FOOD_CATEGORIES),
  estimatedPortions: z.number().int().positive().max(5000),
  estimatedWeightKg: z.number().finite().min(0.1).max(5000),
  storageTier: z.enum(STORAGE_TYPES),
  recommendedSafeWindowHours: z.union([z.literal(2), z.literal(4), z.literal(6), z.literal(8)]),
  allergenTags: z.array(z.string().trim().min(1).max(40)).max(10),
  confidence: z.enum(AI_CONFIDENCE_LEVELS),
});

export type AiFoodAnalysis = z.infer<typeof aiFoodAnalysisSchema>;

export type AiAnalysisMode = "gemini" | "heuristic_fallback";

export type AiFallbackReason =
  "missing_api_key" | "upstream_error" | "upstream_timeout" | "invalid_schema";

export interface AiAnalyzeFoodResponse {
  analysis: AiFoodAnalysis;
  mode: AiAnalysisMode;
  model: string;
  fallbackReason?: AiFallbackReason;
}

export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

interface HeuristicRule {
  pattern: RegExp;
  category: FoodCategory;
  storageTier: StorageType;
  recommendedSafeWindowHours: AiSafeWindowHours;
  titleId: string;
  titleEn: string;
  portionsBase: number;
  weightPerPortionKg: number;
  allergensId: readonly string[];
  allergensEn: readonly string[];
}

const HEURISTIC_RULES: readonly HeuristicRule[] = [
  {
    pattern: /(roti|bread|croissant|bakery|pastry|kue|brioche|donut|cake|baguette)/i,
    category: "bakery",
    storageTier: "ambient",
    recommendedSafeWindowHours: 6,
    titleId: "Paket Roti & Pastry Surplus Layak Konsumsi",
    titleEn: "Assorted Bakery & Pastry Surplus Pack",
    portionsBase: 36,
    weightPerPortionKg: 0.3,
    allergensId: ["gluten", "susu", "telur"],
    allergensEn: ["gluten", "dairy", "eggs"],
  },
  {
    pattern: /(sayur|buah|salad|produce|fruit|veg|pisang|wortel|bayam|apel|tomat)/i,
    category: "produce",
    storageTier: "chilled",
    recommendedSafeWindowHours: 6,
    titleId: "Paket Sayur & Buah Segar Siap Olah",
    titleEn: "Fresh Produce & Cut Fruit Surplus Crate",
    portionsBase: 50,
    weightPerPortionKg: 0.4,
    allergensId: [],
    allergensEn: [],
  },
  {
    pattern: /(rendang|ayam|daging|ikan|protein|meat|chicken|beef|fish|sate|telur)/i,
    category: "protein",
    storageTier: "chilled",
    recommendedSafeWindowHours: 4,
    titleId: "Paket Lauk Protein & Olahan Siap Saji",
    titleEn: "Prepared Protein & Meat Surplus Trays",
    portionsBase: 40,
    weightPerPortionKg: 0.35,
    allergensId: ["kedelai"],
    allergensEn: ["soy"],
  },
  {
    pattern: /(susu|yogurt|keju|dairy|milk|cheese|butter|minuman)/i,
    category: "dairy",
    storageTier: "chilled",
    recommendedSafeWindowHours: 4,
    titleId: "Paket Susu & Produk Olahan Dingin",
    titleEn: "Chilled Dairy & Beverage Surplus Pack",
    portionsBase: 48,
    weightPerPortionKg: 0.32,
    allergensId: ["susu"],
    allergensEn: ["dairy"],
  },
  {
    pattern: /(kemasan|snack|biskuit|kaleng|packaged|rice|beras|mie|pasta|dry)/i,
    category: "packaged",
    storageTier: "ambient",
    recommendedSafeWindowHours: 8,
    titleId: "Paket Pangan Kemasan Tersegel",
    titleEn: "Sealed Packaged Food Staples",
    portionsBase: 60,
    weightPerPortionKg: 0.35,
    allergensId: ["gluten"],
    allergensEn: ["gluten"],
  },
  {
    pattern: /(frozen|beku|es|ice)/i,
    category: "protein",
    storageTier: "frozen",
    recommendedSafeWindowHours: 8,
    titleId: "Paket Makanan Beku Vakum Siap Panaskan",
    titleEn: "Vacuum-Sealed Frozen Meal Surplus",
    portionsBase: 45,
    weightPerPortionKg: 0.4,
    allergensId: ["kedelai"],
    allergensEn: ["soy"],
  },
];

function roundOneDecimal(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Deterministic local heuristic analyzer used cleanly when GEMINI_API_KEY
 * is absent or when Gemini Vision upstream fails/times out.
 */
export function buildHeuristicFoodAnalysis(params: {
  filename?: string | null;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  locale?: Locale;
}): AiFoodAnalysis {
  const locale: Locale = params.locale === "en" ? "en" : "id";
  const rawName = (params.filename ?? "").trim();

  const matchedRule = HEURISTIC_RULES.find((rule) => rule.pattern.test(rawName));

  // Scale portion estimate gently based on photo file size within sensible operational bounds
  const sizeFactor = Math.min(1.4, Math.max(0.8, 0.85 + params.sizeBytes / (4 * 1024 * 1024)));

  if (matchedRule) {
    const estimatedPortions = Math.max(
      10,
      Math.round((matchedRule.portionsBase * sizeFactor) / 5) * 5,
    );
    const estimatedWeightKg = Math.max(
      0.5,
      roundOneDecimal(estimatedPortions * matchedRule.weightPerPortionKg),
    );
    return {
      title: locale === "en" ? matchedRule.titleEn : matchedRule.titleId,
      category: matchedRule.category,
      estimatedPortions,
      estimatedWeightKg,
      storageTier: matchedRule.storageTier,
      recommendedSafeWindowHours: matchedRule.recommendedSafeWindowHours,
      allergenTags: [...(locale === "en" ? matchedRule.allergensEn : matchedRule.allergensId)],
      confidence: "medium",
    };
  }

  const estimatedPortions = Math.max(15, Math.round((30 * sizeFactor) / 5) * 5);
  const estimatedWeightKg = roundOneDecimal(estimatedPortions * 0.4);

  return {
    title:
      locale === "en"
        ? "Prepared Surplus Meal Box Pack"
        : "Paket Makanan Siap Saji Surplus Layak Konsumsi",
    category: "prepared_meal",
    estimatedPortions,
    estimatedWeightKg,
    storageTier: "chilled",
    recommendedSafeWindowHours: 4,
    allergenTags: locale === "en" ? ["soy", "gluten"] : ["kedelai", "gluten"],
    confidence: "low",
  };
}

export function buildGeminiVisionPrompt(locale: Locale): string {
  const languageHint =
    locale === "en"
      ? "Write the `title` and `allergenTags` in concise natural English."
      : "Tulis `title` dan `allergenTags` dalam Bahasa Indonesia yang ringkas dan operasional.";

  return [
    "You are a food safety and surplus rescue assistant for PanganRescue (Indonesian civic-tech food rescue platform).",
    "Inspect the food packaging photo and return ONLY a single valid JSON object with these exact keys:",
    "- title: string (3 to 120 chars, concise descriptive surplus food title)",
    `- category: one of ${FOOD_CATEGORIES.join(" | ")}`,
    "- estimatedPortions: integer between 1 and 5000",
    "- estimatedWeightKg: positive number between 0.1 and 5000 (1 decimal place)",
    `- storageTier: one of ${STORAGE_TYPES.join(" | ")}`,
    "- recommendedSafeWindowHours: integer strictly one of 2, 4, 6, or 8",
    "- allergenTags: array of short allergen strings (e.g. ['gluten', 'dairy']), empty array if none",
    "- confidence: strictly one of 'high', 'medium', or 'low'",
    languageHint,
    "Do not include markdown code fences, prose, or extra keys.",
  ].join("\n");
}

/**
 * Parses and strictly validates raw text from Gemini Vision into AiFoodAnalysis.
 */
export function parseGeminiFoodAnalysisText(rawText: string): AiFoodAnalysis | null {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return null;
  }

  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(unfenced);
  } catch {
    return null;
  }

  const result = aiFoodAnalysisSchema.safeParse(parsedJson);
  return result.success ? result.data : null;
}

export function mergeAllergenTagsIntoNotes(
  existingNotes: string | null | undefined,
  allergenTags: readonly string[],
  locale: Locale,
): string {
  const cleanTags = Array.from(
    new Set(allergenTags.map((tag) => tag.trim()).filter((tag) => tag.length > 0)),
  );
  const base = (existingNotes ?? "").trim();

  if (cleanTags.length === 0) {
    return base;
  }

  const prefix = locale === "en" ? "Estimated allergens:" : "Perkiraan alergen:";
  const allergenLine = `${prefix} ${cleanTags.join(", ")}.`;

  if (!base) {
    return allergenLine;
  }

  if (base.toLowerCase().includes(prefix.toLowerCase())) {
    return base;
  }

  return `${base}\n${allergenLine}`.slice(0, 500);
}
