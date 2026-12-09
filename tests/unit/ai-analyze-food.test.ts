import { beforeEach, describe, expect, it } from "vitest";
import { analyzeFoodWithGeminiOrFallback, POST } from "@/app/api/ai/analyze-food/route";
import {
  aiFoodAnalysisSchema,
  buildHeuristicFoodAnalysis,
  mergeAllergenTagsIntoNotes,
  parseGeminiFoodAnalysisText,
} from "@/lib/domain/ai-food-analysis";
import {
  checkCompositeRateLimit,
  checkRateLimit,
  resetRateLimitBuckets,
} from "@/lib/security/rate-limit";

const SAMPLE_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe("AI Photo-to-Listing Zod schema and parser", () => {
  it("accepts strictly valid structured analysis payloads", () => {
    const parsed = aiFoodAnalysisSchema.safeParse({
      title: "Nasi Box Ayam Bakar Menteng",
      category: "prepared_meal",
      estimatedPortions: 45,
      estimatedWeightKg: 18.0,
      storageTier: "chilled",
      recommendedSafeWindowHours: 4,
      allergenTags: ["kedelai", "gluten"],
      confidence: "high",
    });

    expect(parsed.success).toBe(true);
  });

  it("rejects invalid category, unsupported safe window hours, or invalid confidence", () => {
    expect(
      aiFoodAnalysisSchema.safeParse({
        title: "Invalid Category",
        category: "fast_food",
        estimatedPortions: 20,
        estimatedWeightKg: 8,
        storageTier: "chilled",
        recommendedSafeWindowHours: 4,
        allergenTags: [],
        confidence: "high",
      }).success,
    ).toBe(false);

    expect(
      aiFoodAnalysisSchema.safeParse({
        title: "Invalid Window",
        category: "bakery",
        estimatedPortions: 20,
        estimatedWeightKg: 6,
        storageTier: "ambient",
        recommendedSafeWindowHours: 5,
        allergenTags: [],
        confidence: "medium",
      }).success,
    ).toBe(false);
  });

  it("parses raw and markdown-fenced JSON from Gemini responses", () => {
    const fenced = [
      "```json",
      JSON.stringify({
        title: "Croissant & Roti Gandum Sore",
        category: "bakery",
        estimatedPortions: 30,
        estimatedWeightKg: 9.0,
        storageTier: "ambient",
        recommendedSafeWindowHours: 6,
        allergenTags: ["gluten", "susu"],
        confidence: "high",
      }),
      "```",
    ].join("\n");

    const parsed = parseGeminiFoodAnalysisText(fenced);
    expect(parsed).not.toBeNull();
    expect(parsed?.category).toBe("bakery");
    expect(parsed?.recommendedSafeWindowHours).toBe(6);

    expect(parseGeminiFoodAnalysisText("not valid json")).toBeNull();
  });

  it("merges allergen tags cleanly into safety notes without duplicating prefix", () => {
    const merged = mergeAllergenTagsIntoNotes("Suhu 4C", ["gluten", "susu"], "id");
    expect(merged).toContain("Suhu 4C");
    expect(merged).toContain("Perkiraan alergen: gluten, susu.");

    const second = mergeAllergenTagsIntoNotes(merged, ["gluten", "susu"], "id");
    expect(second).toBe(merged);
  });
});

describe("Heuristic fallback and Gemini Vision orchestration", () => {
  it("produces deterministic category-aware heuristic analysis from filenames", () => {
    const bakery = buildHeuristicFoodAnalysis({
      filename: "croissant-braga.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 420_000,
      locale: "id",
    });
    expect(bakery.category).toBe("bakery");
    expect(bakery.storageTier).toBe("ambient");
    expect(bakery.recommendedSafeWindowHours).toBe(6);
    expect(bakery.confidence).toBe("medium");
    expect(aiFoodAnalysisSchema.safeParse(bakery).success).toBe(true);

    const produce = buildHeuristicFoodAnalysis({
      filename: "fresh-salad-crate.png",
      mimeType: "image/png",
      sizeBytes: 600_000,
      locale: "en",
    });
    expect(produce.category).toBe("produce");
    expect(produce.storageTier).toBe("chilled");
    expect(aiFoodAnalysisSchema.safeParse(produce).success).toBe(true);

    const generic = buildHeuristicFoodAnalysis({
      filename: "IMG_20261209.webp",
      mimeType: "image/webp",
      sizeBytes: 250_000,
      locale: "id",
    });
    expect(generic.category).toBe("prepared_meal");
    expect(generic.confidence).toBe("low");
    expect(aiFoodAnalysisSchema.safeParse(generic).success).toBe(true);
  });

  it("returns heuristic_fallback cleanly when GEMINI_API_KEY is missing", async () => {
    const result = await analyzeFoodWithGeminiOrFallback({
      bytes: SAMPLE_PNG_BYTES,
      mimeType: "image/png",
      filename: "nasi-box.png",
      locale: "id",
      apiKey: "",
    });

    expect(result.mode).toBe("heuristic_fallback");
    expect(result.fallbackReason).toBe("missing_api_key");
    expect(aiFoodAnalysisSchema.safeParse(result.analysis).success).toBe(true);
  });

  it("uses Gemini Vision response when API key is configured and response passes Zod", async () => {
    const mockFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: "Paket Nasi Uduk & Ayam Goreng",
                      category: "prepared_meal",
                      estimatedPortions: 50,
                      estimatedWeightKg: 20,
                      storageTier: "chilled",
                      recommendedSafeWindowHours: 4,
                      allergenTags: ["kacang", "kedelai"],
                      confidence: "high",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    const result = await analyzeFoodWithGeminiOrFallback({
      bytes: SAMPLE_PNG_BYTES,
      mimeType: "image/png",
      filename: "meal.png",
      locale: "id",
      apiKey: "test-key-redacted",
      model: "gemini-2.5-flash",
      fetchImpl: mockFetch,
    });

    expect(result.mode).toBe("gemini");
    expect(result.model).toBe("gemini-2.5-flash");
    expect(result.analysis.title).toBe("Paket Nasi Uduk & Ayam Goreng");
    expect(result.analysis.estimatedPortions).toBe(50);
  });

  it("falls back cleanly when Gemini upstream fails, times out, or returns invalid schema", async () => {
    const failingFetch: typeof fetch = async () =>
      new Response("Service Unavailable", { status: 503 });
    const errResult = await analyzeFoodWithGeminiOrFallback({
      bytes: SAMPLE_PNG_BYTES,
      mimeType: "image/png",
      filename: "roti-tawar.png",
      locale: "id",
      apiKey: "test-key",
      fetchImpl: failingFetch,
    });
    expect(errResult.mode).toBe("heuristic_fallback");
    expect(errResult.fallbackReason).toBe("upstream_error");

    const timeoutFetch: typeof fetch = async () => {
      const err = new Error("Aborted due to timeout");
      err.name = "TimeoutError";
      throw err;
    };
    const timeoutResult = await analyzeFoodWithGeminiOrFallback({
      bytes: SAMPLE_PNG_BYTES,
      mimeType: "image/png",
      filename: "roti-tawar.png",
      locale: "id",
      apiKey: "test-key",
      fetchImpl: timeoutFetch,
    });
    expect(timeoutResult.mode).toBe("heuristic_fallback");
    expect(timeoutResult.fallbackReason).toBe("upstream_timeout");

    const badSchemaFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: '{"title":"x"}' }] } }],
        }),
        { status: 200 },
      );
    const schemaResult = await analyzeFoodWithGeminiOrFallback({
      bytes: SAMPLE_PNG_BYTES,
      mimeType: "image/png",
      filename: "roti-tawar.png",
      locale: "id",
      apiKey: "test-key",
      fetchImpl: badSchemaFetch,
    });
    expect(schemaResult.mode).toBe("heuristic_fallback");
    expect(schemaResult.fallbackReason).toBe("invalid_schema");
  });

  it("rejects unauthenticated requests to POST /api/ai/analyze-food with JSON 401", async () => {
    const prevForceDemo = process.env.PANGANRESCUE_FORCE_DEMO;
    process.env.PANGANRESCUE_FORCE_DEMO = "true";
    try {
      const request = new Request("http://localhost:3000/api/ai/analyze-food", {
        method: "POST",
      });
      const response = await POST(request);
      expect(response.status).toBe(401);
      const body = (await response.json()) as { error?: { code?: string } };
      expect(body.error?.code).toBe("UNAUTHORIZED");
    } finally {
      if (prevForceDemo === undefined) {
        delete process.env.PANGANRESCUE_FORCE_DEMO;
      } else {
        process.env.PANGANRESCUE_FORCE_DEMO = prevForceDemo;
      }
    }
  });
});

describe("Sliding-window rate limiter", () => {
  beforeEach(() => {
    resetRateLimitBuckets();
  });

  it("enforces request limit per window and recovers after window expiry", () => {
    const start = 1_700_000_000_000;
    const cfg = { limit: 3, windowMs: 60_000 };

    expect(checkRateLimit("user:1", cfg, start).allowed).toBe(true);
    expect(checkRateLimit("user:1", cfg, start + 1_000).allowed).toBe(true);
    expect(checkRateLimit("user:1", cfg, start + 2_000).allowed).toBe(true);

    const blocked = checkRateLimit("user:1", cfg, start + 3_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(57);

    // Different bucket remains unaffected
    expect(checkRateLimit("user:2", cfg, start + 3_000).allowed).toBe(true);

    // Original bucket recovers after 60s window passes
    const recovered = checkRateLimit("user:1", cfg, start + 61_000);
    expect(recovered.allowed).toBe(true);
  });

  it("blocks composite user+IP checks when either key hits the limit", () => {
    const start = 1_700_000_000_000;
    const cfg = { limit: 2, windowMs: 60_000 };

    expect(checkCompositeRateLimit(["u:1", "ip:1.1.1.1"], cfg, start).allowed).toBe(true);
    expect(checkCompositeRateLimit(["u:2", "ip:1.1.1.1"], cfg, start + 500).allowed).toBe(true);

    // Third request from a new user on the same IP is blocked by the IP bucket
    const blocked = checkCompositeRateLimit(["u:3", "ip:1.1.1.1"], cfg, start + 1_000);
    expect(blocked.allowed).toBe(false);
  });
});
