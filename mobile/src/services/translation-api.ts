import {
  AI_TRANSLATION_TIMEOUT_MS,
  apiRequestWithMeta,
} from "@/services/api-client";
import { ApiError } from "@/services/api-errors";
import type {
  TranslateTextRequest,
  TranslateTextResponse,
} from "@/types/api";
import {
  getCachedTranslation,
  recordTranslationTiming,
  setCachedTranslation,
} from "@/utils/translation-cache";

export interface TranslateTextOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  bypassCache?: boolean;
}

export interface TranslateTextTimedResult {
  response: TranslateTextResponse;
  cacheHit: boolean;
  elapsedMs: number;
  backendElapsedMs: number | null;
}

export async function translateTextWithTiming(
  payload: TranslateTextRequest,
  options: TranslateTextOptions = {},
): Promise<TranslateTextTimedResult> {
  const startedAt = Date.now();

  if (!options.bypassCache) {
    const cached = getCachedTranslation(
      payload.sourceLanguage,
      payload.targetLanguage,
      payload.text,
    );
    if (cached) {
      const elapsedMs = Date.now() - startedAt;
      recordTranslationTiming({
        sourceLanguage: payload.sourceLanguage,
        targetLanguage: payload.targetLanguage,
        usedAutoDetect: payload.sourceLanguage === "auto",
        cacheHit: true,
        inputLength: payload.text.length,
        elapsedMs,
      });

      return {
        response: {
          success: true,
          message: "Dịch thành công (cache).",
          data: cached,
        },
        cacheHit: true,
        elapsedMs,
        backendElapsedMs: 0,
      };
    }
  }

  const rawResult = await apiRequestWithMeta<TranslateTextResponse>(
    "/api/translations",
    {
      method: "POST",
      body: payload,
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? AI_TRANSLATION_TIMEOUT_MS,
    },
  );

  const response = rawResult.data;

  if (
    response?.success !== true ||
    !response.data ||
    typeof response.data.translatedText !== "string"
  ) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: rawResult.status,
      userMessage:
        "Backend không trả về dữ liệu bản dịch đúng định dạng mong đợi.",
      retryable: true,
    });
  }

  setCachedTranslation(
    payload.sourceLanguage,
    payload.targetLanguage,
    payload.text,
    response.data,
  );

  const totalElapsedMs = Date.now() - startedAt;
  recordTranslationTiming({
    sourceLanguage: payload.sourceLanguage,
    targetLanguage: payload.targetLanguage,
    usedAutoDetect: payload.sourceLanguage === "auto",
    cacheHit: false,
    inputLength: payload.text.length,
    elapsedMs: totalElapsedMs,
  });

  return {
    response,
    cacheHit: false,
    elapsedMs: totalElapsedMs,
    backendElapsedMs: rawResult.elapsedMs,
  };
}

export async function translateText(
  payload: TranslateTextRequest,
  options: TranslateTextOptions = {},
): Promise<TranslateTextResponse> {
  const result = await translateTextWithTiming(payload, options);
  return result.response;
}
