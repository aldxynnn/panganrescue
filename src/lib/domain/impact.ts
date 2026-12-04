export const DEFAULT_CO2_FACTOR_KG_PER_KG = 2.5;
export const DEFAULT_GRAMS_PER_PORTION = 400;

const CATEGORY_CO2_FACTORS: Readonly<Record<string, number>> = {
  prepared_meal: 2.8,
  protein: 4.2,
  dairy: 3.1,
  bakery: 1.7,
  produce: 1.4,
  packaged: 2.0,
};

export interface ImpactEventInput {
  weight_kg: number;
  portions: number;
  co2_saved_kg: number;
}

export interface ImpactSummary {
  totalWeightKg: number;
  totalPortions: number;
  totalCo2SavedKg: number;
  rescueCount: number;
}

function roundTwoDecimals(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function getCo2FactorForCategory(foodCategory?: string): number {
  if (!foodCategory) {
    return DEFAULT_CO2_FACTOR_KG_PER_KG;
  }
  const normalized = foodCategory.trim().toLowerCase();
  return CATEGORY_CO2_FACTORS[normalized] ?? DEFAULT_CO2_FACTOR_KG_PER_KG;
}

/**
 * Calculates avoided greenhouse gas emissions in kg CO2e for rescued food weight.
 */
export function calculateCo2SavedKg(weightKg: number, foodCategory?: string): number {
  if (!Number.isFinite(weightKg) || weightKg < 0) {
    throw new Error("weightKg must be a finite non-negative number.");
  }
  const factor = getCo2FactorForCategory(foodCategory);
  return roundTwoDecimals(weightKg * factor);
}

/**
 * Estimates standard meal portions from surplus weight in kilograms.
 */
export function estimateMealsFromWeightKg(
  weightKg: number,
  gramsPerPortion: number = DEFAULT_GRAMS_PER_PORTION,
): number {
  if (!Number.isFinite(weightKg) || weightKg < 0) {
    throw new Error("weightKg must be a finite non-negative number.");
  }
  if (!Number.isFinite(gramsPerPortion) || gramsPerPortion <= 0) {
    throw new Error("gramsPerPortion must be a positive finite number.");
  }
  if (weightKg === 0) {
    return 0;
  }
  return Math.max(1, Math.round((weightKg * 1000) / gramsPerPortion));
}

/**
 * Aggregates recorded rescue impact events into deterministic totals.
 */
export function summarizeImpactEvents(events: readonly ImpactEventInput[]): ImpactSummary {
  let totalWeight = 0;
  let totalPortions = 0;
  let totalCo2 = 0;

  for (const event of events) {
    if (!Number.isFinite(event.weight_kg) || event.weight_kg < 0) {
      throw new Error("Event weight_kg must be a finite non-negative number.");
    }
    if (!Number.isFinite(event.portions) || event.portions < 0) {
      throw new Error("Event portions must be a finite non-negative number.");
    }
    if (!Number.isFinite(event.co2_saved_kg) || event.co2_saved_kg < 0) {
      throw new Error("Event co2_saved_kg must be a finite non-negative number.");
    }

    totalWeight += event.weight_kg;
    totalPortions += Math.floor(event.portions);
    totalCo2 += event.co2_saved_kg;
  }

  return {
    totalWeightKg: roundTwoDecimals(totalWeight),
    totalPortions,
    totalCo2SavedKg: roundTwoDecimals(totalCo2),
    rescueCount: events.length,
  };
}
