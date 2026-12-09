import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth/api-guard";
import {
  buildGeminiVisionPrompt,
  buildHeuristicFoodAnalysis,
  DEFAULT_GEMINI_MODEL,
  parseGeminiFoodAnalysisText,
  type AiAnalyzeFoodResponse,
  type AiFallbackReason,
} from "@/lib/domain/ai-food-analysis";
import {
  validateImageUploadMeta,
  verifyImageMagicBytes,
  type AllowedImageMimeType,
} from "@/lib/domain/upload";
import type { Locale } from "@/lib/i18n/types";
import { logger } from "@/lib/observability/logger";
import { checkCompositeRateLimit, extractClientIp } from "@/lib/security/rate-limit";

export const dynamic = "force-dynamic";

const AI_ANALYZE_RATE_LIMIT = {
  limit: 10,
  windowMs: 60_000,
} as const;

const GEMINI_TIMEOUT_MS = 12_000;

interface GeminiCandidatePart {
  text?: string;
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: {
      parts?: GeminiCandidatePart[];
    };
  }>;
}

function apiError(
  status: number,
  code: string,
  message: string,
  extraHeaders?: Record<string, string>,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    { status, ...(extraHeaders ? { headers: extraHeaders } : {}) },
  );
}

export async function analyzeFoodWithGeminiOrFallback(params: {
  bytes: Uint8Array;
  mimeType: AllowedImageMimeType;
  filename?: string | null;
  locale: Locale;
  apiKey?: string | null;
  model?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<AiAnalyzeFoodResponse> {
  const apiKey = params.apiKey?.trim() ?? "";
  const model = params.model?.trim() || DEFAULT_GEMINI_MODEL;

  const makeFallback = (fallbackReason: AiFallbackReason): AiAnalyzeFoodResponse => ({
    analysis: buildHeuristicFoodAnalysis({
      filename: params.filename,
      mimeType: params.mimeType,
      sizeBytes: params.bytes.byteLength,
      locale: params.locale,
    }),
    mode: "heuristic_fallback",
    model: "heuristic-v1",
    fallbackReason,
  });

  if (!apiKey) {
    return makeFallback("missing_api_key");
  }

  const fetchFn = params.fetchImpl ?? fetch;
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model,
  )}:generateContent`;

  try {
    const base64Image = Buffer.from(params.bytes).toString("base64");
    const response = await fetchFn(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { text: buildGeminiVisionPrompt(params.locale) },
              {
                inlineData: {
                  mimeType: params.mimeType,
                  data: base64Image,
                },
              },
            ],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          temperature: 0.2,
          maxOutputTokens: 512,
        },
      }),
      signal: AbortSignal.timeout(GEMINI_TIMEOUT_MS),
    });

    if (!response.ok) {
      logger.warn({
        route: "/api/ai/analyze-food",
        event: "gemini_upstream_non_ok",
        metadata: { status: response.status, model },
      });
      return makeFallback("upstream_error");
    }

    const payload = (await response.json()) as GeminiGenerateResponse;
    const rawText =
      payload.candidates?.[0]?.content?.parts
        ?.map((part) => (typeof part.text === "string" ? part.text : ""))
        .join("\n") ?? "";

    const validated = parseGeminiFoodAnalysisText(rawText);
    if (!validated) {
      return makeFallback("invalid_schema");
    }

    return {
      analysis: validated,
      mode: "gemini",
      model,
    };
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    logger.warn({
      route: "/api/ai/analyze-food",
      event: isTimeout ? "gemini_upstream_timeout" : "gemini_upstream_error",
      metadata: { model },
      error,
    });
    return makeFallback(isTimeout ? "upstream_timeout" : "upstream_error");
  }
}

export async function POST(request: Request): Promise<NextResponse> {
  const auth = await requireApiUser();
  if (!auth.ok) {
    return auth.response;
  }

  const clientIp = extractClientIp(request);
  const rateLimit = checkCompositeRateLimit(
    [`ai-analyze:user:${auth.user.id}`, `ai-analyze:ip:${clientIp}`],
    AI_ANALYZE_RATE_LIMIT,
  );

  if (!rateLimit.allowed) {
    logger.warn({
      route: "/api/ai/analyze-food",
      event: "rate_limit_exceeded",
      metadata: { actorId: auth.user.id, retryAfterSec: rateLimit.retryAfterSec },
    });
    return apiError(
      429,
      "RATE_LIMITED",
      "Too many AI analysis requests. Please wait before trying again.",
      { "Retry-After": String(rateLimit.retryAfterSec) },
    );
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return apiError(400, "INVALID_FORM_DATA", "Request must be multipart/form-data.");
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return apiError(400, "MISSING_FILE", "An image file field named 'file' is required.");
  }

  const metaCheck = validateImageUploadMeta({
    mimeType: fileEntry.type,
    sizeBytes: fileEntry.size,
  });

  if (!metaCheck.ok) {
    const status = metaCheck.code === "FILE_TOO_LARGE" ? 413 : 400;
    return apiError(status, metaCheck.code, metaCheck.message);
  }

  const buffer = await fileEntry.arrayBuffer();
  const bytes = new Uint8Array(buffer);

  if (!verifyImageMagicBytes(bytes, metaCheck.mimeType)) {
    return apiError(
      400,
      "INVALID_IMAGE_SIGNATURE",
      "File contents do not match the declared JPEG, PNG, or WebP format.",
    );
  }

  const rawLocale = formData.get("locale");
  const locale: Locale = rawLocale === "en" ? "en" : "id";

  const result = await analyzeFoodWithGeminiOrFallback({
    bytes,
    mimeType: metaCheck.mimeType,
    filename: fileEntry.name,
    locale,
    apiKey: process.env.GEMINI_API_KEY,
    model: process.env.GEMINI_MODEL,
  });

  return NextResponse.json(result, {
    status: 200,
    headers: {
      "X-RateLimit-Limit": String(rateLimit.limit),
      "X-RateLimit-Remaining": String(rateLimit.remaining),
    },
  });
}
