import { describe, expect, it } from "vitest";
import {
  DEFAULT_CO2_FACTOR_KG_PER_KG,
  calculateCo2SavedKg,
  estimateMealsFromWeightKg,
  getCo2FactorForCategory,
  summarizeImpactEvents,
} from "@/lib/domain/impact";

describe("impact CO2 and meal telemetry helpers", () => {
  it("uses category-specific CO2 multipliers with fallback to default 2.5", () => {
    expect(getCo2FactorForCategory()).toBe(DEFAULT_CO2_FACTOR_KG_PER_KG);
    expect(getCo2FactorForCategory("unknown_category")).toBe(DEFAULT_CO2_FACTOR_KG_PER_KG);
    expect(getCo2FactorForCategory("protein")).toBe(4.2);
    expect(getCo2FactorForCategory("prepared_meal")).toBe(2.8);
    expect(getCo2FactorForCategory("bakery")).toBe(1.7);
  });

  it("calculates CO2 saved with two-decimal rounding and rejects invalid weights", () => {
    expect(calculateCo2SavedKg(10)).toBe(25);
    expect(calculateCo2SavedKg(19.2, "bakery")).toBe(32.64);
    expect(calculateCo2SavedKg(0, "protein")).toBe(0);
    expect(() => calculateCo2SavedKg(-1)).toThrow();
    expect(() => calculateCo2SavedKg(Number.NaN)).toThrow();
  });

  it("estimates portions cleanly from weight in kilograms", () => {
    expect(estimateMealsFromWeightKg(0)).toBe(0);
    expect(estimateMealsFromWeightKg(0.1)).toBe(1);
    expect(estimateMealsFromWeightKg(34)).toBe(85);
    expect(() => estimateMealsFromWeightKg(-5)).toThrow();
    expect(() => estimateMealsFromWeightKg(10, 0)).toThrow();
  });

  it("summarizes impact events accurately", () => {
    const summary = summarizeImpactEvents([
      { weight_kg: 44, portions: 110, co2_saved_kg: 110 },
      { weight_kg: 27, portions: 90, co2_saved_kg: 67.5 },
      { weight_kg: 62.5, portions: 150, co2_saved_kg: 156.25 },
    ]);

    expect(summary).toEqual({
      totalWeightKg: 133.5,
      totalPortions: 350,
      totalCo2SavedKg: 333.75,
      rescueCount: 3,
    });

    expect(() =>
      summarizeImpactEvents([{ weight_kg: -1, portions: 10, co2_saved_kg: 2 }]),
    ).toThrow();
  });
});
