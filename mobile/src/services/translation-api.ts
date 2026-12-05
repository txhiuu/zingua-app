import * as Network from "expo-network";
import { fetch as expoFetch } from "expo/fetch";

import {
  AI_TRANSLATION_TIMEOUT_MS,
  apiRequestWithMeta,
  resolveEndpoint,
} from "@/services/api-client";
import {
  ApiError,
  mapHttpStatusToApiError,
  mapNetworkThrowableToApiError,
} from "@/services/api-errors";
import type {
  ApiErrorBody,
  TextTranslationStreamEvent,
  TranslateTextData,
  TranslateTextRequest,
  TranslateTextResponse,
} from "@/types/api";
import { NdjsonLineParser } from "@/utils/ndjson";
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

export interface StreamTextTranslationCallbacks {
  onEvent?: (event: TextTranslationStreamEvent) => void;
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

async function checkIsNetworkConnected(): Promise<boolean | null> {
  try {
    const state = await Network.getNetworkStateAsync();
    return typeof state.isConnected === "boolean" ? state.isConnected : null;
  } catch {
    return null;
  }
}

function streamTextViaXhr(
  url: string,
  payload: TranslateTextRequest,
  signal: AbortSignal,
  idleTimeoutMs: number,
  callbacks: StreamTextTranslationCallbacks,
): Promise<TranslateTextData> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const parser = new NdjsonLineParser<TextTranslationStreamEvent>();
    let lastIndex = 0;
    let settled = false;
    let didTimeout = false;
    let finalData: TranslateTextData | null = null;
    let watchdogId: ReturnType<typeof setTimeout> | null = null;

    const resetWatchdog = () => {
      if (watchdogId !== null) clearTimeout(watchdogId);
      watchdogId = setTimeout(() => {
        didTimeout = true;
        try {
          xhr.abort();
        } catch {
          // Ignore
        }
      }, idleTimeoutMs);
    };

    const cleanup = () => {
      if (watchdogId !== null) clearTimeout(watchdogId);
      signal.removeEventListener("abort", handleAbort);
    };

    const fail = (err: ApiError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const handleAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore
      }
      fail(
        new ApiError({
          code: "CANCELLED",
          status: null,
          userMessage: "Đã hủy dịch văn bản.",
          isCancelled: true,
          retryable: true,
        }),
      );
    };

    if (signal.aborted) {
      handleAbort();
      return;
    }

    signal.addEventListener("abort", handleAbort);
    resetWatchdog();

    const consumeEvents = (events: TextTranslationStreamEvent[]) => {
      for (const ev of events) {
        resetWatchdog();
        if (ev.type === "error") {
          throw mapHttpStatusToApiError(ev.status ?? 502, {
            success: false,
            message: ev.message,
          });
        }
        callbacks.onEvent?.(ev);
        if (ev.type === "done") {
          finalData = ev.data;
        }
      }
    };

    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.setRequestHeader("Accept", "application/x-ndjson");

    xhr.onprogress = () => {
      if (settled || xhr.status < 200 || xhr.status >= 300) return;
      const responseText = xhr.responseText ?? "";
      if (responseText.length <= lastIndex) return;
      const delta = responseText.slice(lastIndex);
      lastIndex = responseText.length;
      try {
        consumeEvents(parser.pushText(delta));
      } catch (err) {
        xhr.abort();
        fail(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage: "Lỗi đọc dữ liệu dịch từng phần.",
                retryable: true,
              }),
        );
      }
    };

    xhr.onload = () => {
      if (settled) return;
      if (xhr.status < 200 || xhr.status >= 300) {
        let body: ApiErrorBody | null = null;
        try {
          body = JSON.parse(xhr.responseText ?? "") as ApiErrorBody;
        } catch {
          body = null;
        }
        fail(mapHttpStatusToApiError(xhr.status, body));
        return;
      }
      try {
        const responseText = xhr.responseText ?? "";
        if (responseText.length > lastIndex) {
          consumeEvents(parser.pushText(responseText.slice(lastIndex)));
        }
        consumeEvents(parser.flush());
        if (!finalData) {
          fail(
            new ApiError({
              code: "BAD_GATEWAY",
              status: xhr.status,
              userMessage: "Kết nối AI kết thúc trước khi hoàn tất bản dịch.",
              retryable: true,
            }),
          );
          return;
        }
        settled = true;
        cleanup();
        resolve(finalData);
      } catch (err) {
        fail(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage: "Không thể đọc dữ liệu bản dịch.",
                retryable: true,
              }),
        );
      }
    };

    xhr.onerror = () => {
      fail(
        mapNetworkThrowableToApiError(new Error("Network request failed"), {
          didTimeout,
          timeoutSeconds: Math.round(idleTimeoutMs / 1000),
        }),
      );
    };

    xhr.onabort = () => {
      fail(
        mapNetworkThrowableToApiError(new Error("Aborted"), {
          didTimeout,
          wasCancelled: !didTimeout,
          timeoutSeconds: Math.round(idleTimeoutMs / 1000),
        }),
      );
    };

    xhr.send(JSON.stringify(payload));
  });
}

/**
 * Progressive streaming translation for long multi-paragraph OCR or text content.
 * Returns cached translation immediately if present, otherwise streams chunks via NDJSON.
 */
export async function streamTextTranslation(
  payload: TranslateTextRequest,
  callbacks: StreamTextTranslationCallbacks = {},
  options: TranslateTextOptions = {},
): Promise<TranslateTextData> {
  const startedAt = Date.now();

  if (!options.bypassCache) {
    const cached = getCachedTranslation(
      payload.sourceLanguage,
      payload.targetLanguage,
      payload.text,
    );
    if (cached) {
      return cached;
    }
  }

  const idleTimeoutMs = options.timeoutMs ?? AI_TRANSLATION_TIMEOUT_MS;
  const url = await resolveEndpoint("/api/translations/stream");
  const controller = new AbortController();
  let didTimeout = false;
  let wasCancelled = false;
  let watchdogId: ReturnType<typeof setTimeout> | null = null;

  const resetWatchdog = () => {
    if (watchdogId !== null) clearTimeout(watchdogId);
    watchdogId = setTimeout(() => {
      didTimeout = true;
      controller.abort();
    }, idleTimeoutMs);
  };

  const handleCallerAbort = () => {
    wasCancelled = true;
    controller.abort();
  };

  if (options.signal?.aborted) {
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Đã hủy dịch văn bản.",
      isCancelled: true,
      retryable: true,
    });
  }

  options.signal?.addEventListener("abort", handleCallerAbort);
  resetWatchdog();

  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  try {
    const response = await expoFetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/x-ndjson",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      const rawText = await response.text().catch(() => "");
      let errorBody: ApiErrorBody | null = null;
      if (rawText.trim()) {
        try {
          errorBody = JSON.parse(rawText) as ApiErrorBody;
        } catch {
          errorBody = null;
        }
      }
      throw mapHttpStatusToApiError(response.status, errorBody);
    }

    const bodyReader = response.body?.getReader?.();
    let finalData: TranslateTextData | null = null;

    if (!bodyReader) {
      if (watchdogId !== null) clearTimeout(watchdogId);
      finalData = await streamTextViaXhr(
        url,
        payload,
        controller.signal,
        idleTimeoutMs,
        callbacks,
      );
    } else {
      reader = bodyReader;
      const parser = new NdjsonLineParser<TextTranslationStreamEvent>();

      const consume = (events: TextTranslationStreamEvent[]) => {
        for (const ev of events) {
          resetWatchdog();
          if (ev.type === "error") {
            throw mapHttpStatusToApiError(ev.status ?? 502, {
              success: false,
              message: ev.message,
            });
          }
          callbacks.onEvent?.(ev);
          if (ev.type === "done") {
            finalData = ev.data;
          }
        }
      };

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          consume(parser.flush());
          break;
        }
        if (value && value.byteLength > 0) {
          consume(parser.pushChunk(value));
        }
      }
    }

    if (!finalData) {
      throw new ApiError({
        code: "BAD_GATEWAY",
        status: 502,
        userMessage: "Luồng dịch văn bản kết thúc trước khi hoàn tất.",
        retryable: true,
      });
    }

    setCachedTranslation(
      payload.sourceLanguage,
      payload.targetLanguage,
      payload.text,
      finalData,
    );

    recordTranslationTiming({
      sourceLanguage: payload.sourceLanguage,
      targetLanguage: payload.targetLanguage,
      usedAutoDetect: payload.sourceLanguage === "auto",
      cacheHit: false,
      inputLength: payload.text.length,
      elapsedMs: Date.now() - startedAt,
    });

    return finalData;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    const networkConnected =
      wasCancelled || didTimeout ? null : await checkIsNetworkConnected();
    throw mapNetworkThrowableToApiError(error, {
      didTimeout,
      wasCancelled,
      networkConnected,
      timeoutSeconds: Math.round(idleTimeoutMs / 1000),
    });
  } finally {
    if (watchdogId !== null) clearTimeout(watchdogId);
    options.signal?.removeEventListener("abort", handleCallerAbort);
    if (reader) {
      await reader.cancel().catch(() => {});
      try {
        reader.releaseLock();
      } catch {
        // Ignore
      }
    }
  }
}
