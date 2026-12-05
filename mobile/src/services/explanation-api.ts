import * as Network from "expo-network";
import { fetch as expoFetch } from "expo/fetch";

import { resolveEndpoint } from "@/services/api-client";
import {
  ApiError,
  mapHttpStatusToApiError,
  mapNetworkThrowableToApiError,
} from "@/services/api-errors";
import type {
  ApiErrorBody,
  ExplanationChatRequest,
  ExplanationStreamEvent,
  ExplanationStreamMetrics,
  ExplanationStreamPhase,
} from "@/types/api";
import { NdjsonLineParser } from "@/utils/ndjson";

const EXPLANATION_TIMEOUT_MS = 135_000;

export interface StreamExplanationCallbacks {
  onPhaseChange?: (phase: ExplanationStreamPhase) => void;
  onEvent?: (event: ExplanationStreamEvent) => void;
}

export interface StreamExplanationOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  baseUrl?: string;
}

let activeStreamController: AbortController | null = null;

export function isExplanationStreamActive(): boolean {
  return activeStreamController !== null;
}

export function abortActiveExplanationStream(): void {
  activeStreamController?.abort();
}

async function checkIsNetworkConnected(): Promise<boolean | null> {
  try {
    const state = await Network.getNetworkStateAsync();
    return typeof state.isConnected === "boolean" ? state.isConnected : null;
  } catch {
    return null;
  }
}

interface StreamRunState {
  startedAt: number;
  ttftMs: number | null;
  serverFirstTokenMs: number | null;
  serverTotalMs: number | null;
  chunkCount: number;
  tokenEvents: number;
  charCount: number;
  droppedHistory: number;
  truncated: boolean;
  finished: boolean;
}

function createInitialRunState(startedAt: number): StreamRunState {
  return {
    startedAt,
    ttftMs: null,
    serverFirstTokenMs: null,
    serverTotalMs: null,
    chunkCount: 0,
    tokenEvents: 0,
    charCount: 0,
    droppedHistory: 0,
    truncated: false,
    finished: false,
  };
}

function handleParsedEvents(
  events: ExplanationStreamEvent[],
  state: StreamRunState,
  callbacks: StreamExplanationCallbacks,
): void {
  for (const event of events) {
    if (event.type === "error") {
      throw new ApiError({
        code: "BAD_GATEWAY",
        status: null,
        userMessage:
          event.message || "AI không thể hoàn thành lời giải thích.",
        retryable: true,
      });
    }

    if (event.type === "meta") {
      state.droppedHistory = event.dropped;
      callbacks.onPhaseChange?.("waiting_first_token");
      callbacks.onEvent?.(event);
      continue;
    }

    if (event.type === "token") {
      if (state.ttftMs === null) {
        state.ttftMs = Date.now() - state.startedAt;
        callbacks.onPhaseChange?.("streaming");
      }
      state.tokenEvents += 1;
      state.charCount += event.text.length;
      callbacks.onEvent?.(event);
      continue;
    }

    if (event.type === "done") {
      state.finished = true;
      state.truncated = event.truncated;
      state.serverFirstTokenMs = event.firstTokenMs;
      state.serverTotalMs = event.totalMs;
      callbacks.onEvent?.(event);
    }
  }
}

function streamViaXmlHttpRequest(
  url: string,
  payload: ExplanationChatRequest,
  signal: AbortSignal,
  timeoutMs: number,
  state: StreamRunState,
  callbacks: StreamExplanationCallbacks,
): Promise<ExplanationStreamMetrics> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const parser = new NdjsonLineParser<ExplanationStreamEvent>();
    let lastIndex = 0;
    let headersChecked = false;
    let settled = false;

    const cleanup = () => {
      signal.removeEventListener("abort", handleAbort);
    };

    const failWith = (error: ApiError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const handleAbort = () => {
      xhr.abort();
      failWith(
        new ApiError({
          code: "CANCELLED",
          status: null,
          userMessage: "Đã hủy luồng giải thích AI.",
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
    xhr.open("POST", url);
    xhr.setRequestHeader("Content-Type", "application/json");
    xhr.timeout = timeoutMs;

    const inspectHeaders = () => {
      if (headersChecked || xhr.readyState < 2) return;
      headersChecked = true;
      const contentType = xhr.getResponseHeader("content-type") ?? "";
      if (xhr.status >= 200 && xhr.status < 300) {
        if (!contentType.includes("application/x-ndjson")) {
          xhr.abort();
          failWith(
            new ApiError({
              code: "UNEXPECTED_RESPONSE",
              status: xhr.status,
              userMessage:
                "API giải thích không trả về luồng NDJSON đúng định dạng.",
              retryable: true,
            }),
          );
          return;
        }
        callbacks.onPhaseChange?.("waiting_first_token");
      }
    };

    xhr.onreadystatechange = () => {
      inspectHeaders();
    };

    xhr.onprogress = () => {
      if (settled || xhr.status < 200 || xhr.status >= 300) return;
      inspectHeaders();
      const responseText = xhr.responseText ?? "";
      if (responseText.length <= lastIndex) return;
      const delta = responseText.slice(lastIndex);
      lastIndex = responseText.length;
      state.chunkCount += 1;
      try {
        const events = parser.pushText(delta);
        handleParsedEvents(events, state, callbacks);
      } catch (err) {
        xhr.abort();
        failWith(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage:
                  err instanceof Error
                    ? err.message
                    : "Lỗi đọc dữ liệu NDJSON.",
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
          body = JSON.parse(xhr.responseText) as ApiErrorBody;
        } catch {
          body = null;
        }
        failWith(mapHttpStatusToApiError(xhr.status, body));
        return;
      }

      try {
        const responseText = xhr.responseText ?? "";
        if (responseText.length > lastIndex) {
          const tail = responseText.slice(lastIndex);
          lastIndex = responseText.length;
          state.chunkCount += 1;
          handleParsedEvents(parser.pushText(tail), state, callbacks);
        }
        handleParsedEvents(parser.flush(), state, callbacks);

        if (!state.finished) {
          failWith(
            new ApiError({
              code: "BAD_GATEWAY",
              status: xhr.status,
              userMessage: "Kết nối AI kết thúc trước khi nhận sự kiện hoàn tất.",
              retryable: true,
            }),
          );
          return;
        }

        settled = true;
        cleanup();
        callbacks.onPhaseChange?.("completed");
        resolve({
          ttftMs: state.ttftMs,
          serverFirstTokenMs: state.serverFirstTokenMs,
          totalMs: Date.now() - state.startedAt,
          serverTotalMs: state.serverTotalMs,
          chunkCount: state.chunkCount,
          tokenEvents: state.tokenEvents,
          charCount: state.charCount,
          droppedHistory: state.droppedHistory,
          truncated: state.truncated,
          transport: "xhr",
        });
      } catch (err) {
        failWith(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage:
                  err instanceof Error
                    ? err.message
                    : "Không thể hoàn tất đọc dữ liệu stream.",
                retryable: true,
              }),
        );
      }
    };

    xhr.onerror = () => {
      failWith(
        mapNetworkThrowableToApiError(new Error("Network request failed")),
      );
    };

    xhr.ontimeout = () => {
      failWith(
        mapNetworkThrowableToApiError(new Error("timeout"), {
          didTimeout: true,
          timeoutSeconds: Math.round(timeoutMs / 1000),
        }),
      );
    };

    xhr.onabort = () => {
      failWith(
        mapNetworkThrowableToApiError(new Error("aborted"), {
          wasCancelled: true,
        }),
      );
    };

    xhr.send(JSON.stringify(payload));
  });
}

export async function streamExplanation(
  payload: ExplanationChatRequest,
  callbacks: StreamExplanationCallbacks = {},
  options: StreamExplanationOptions = {},
): Promise<ExplanationStreamMetrics> {
  if (activeStreamController !== null) {
    throw new ApiError({
      code: "TOO_MANY_REQUESTS",
      status: 429,
      userMessage:
        "Đang có một phiên AI giải thích đang chạy. Hãy đợi xong hoặc hủy trước khi gửi lượt mới.",
      retryable: true,
    });
  }

  if (options.signal?.aborted) {
    callbacks.onPhaseChange?.("cancelled");
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Yêu cầu giải thích đã được hủy.",
      isCancelled: true,
      retryable: true,
    });
  }

  const url = await resolveEndpoint("/api/explanations/chat", options.baseUrl);
  const timeoutMs = options.timeoutMs ?? EXPLANATION_TIMEOUT_MS;
  const controller = new AbortController();
  activeStreamController = controller;

  let didTimeout = false;
  let wasCancelled = false;

  const handleCallerAbort = () => {
    wasCancelled = true;
    controller.abort();
  };

  options.signal?.addEventListener("abort", handleCallerAbort);

  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const state = createInitialRunState(Date.now());
  callbacks.onPhaseChange?.("connecting");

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

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("application/x-ndjson")) {
      throw new ApiError({
        code: "UNEXPECTED_RESPONSE",
        status: response.status,
        userMessage:
          "API giải thích chưa trả về đúng luồng application/x-ndjson.",
        retryable: true,
      });
    }

    const bodyReader = response.body?.getReader?.();
    if (!bodyReader) {
      // Fall back to incremental XHR only when runtime lacks ReadableStream reader.
      return await streamViaXmlHttpRequest(
        url,
        payload,
        controller.signal,
        timeoutMs,
        createInitialRunState(state.startedAt),
        callbacks,
      );
    }

    reader = bodyReader;
    callbacks.onPhaseChange?.("waiting_first_token");
    const parser = new NdjsonLineParser<ExplanationStreamEvent>();

    while (true) {
      const { value, done } = await reader.read();
      if (done) {
        const trailing = parser.flush();
        handleParsedEvents(trailing, state, callbacks);
        break;
      }

      if (value && value.byteLength > 0) {
        state.chunkCount += 1;
        const events = parser.pushChunk(value);
        handleParsedEvents(events, state, callbacks);
      }
    }

    if (!state.finished) {
      throw new ApiError({
        code: "BAD_GATEWAY",
        status: response.status,
        userMessage:
          "Luồng phản hồi AI kết thúc bất thường trước khi nhận sự kiện hoàn tất.",
        retryable: true,
      });
    }

    callbacks.onPhaseChange?.("completed");

    return {
      ttftMs: state.ttftMs,
      serverFirstTokenMs: state.serverFirstTokenMs,
      totalMs: Date.now() - state.startedAt,
      serverTotalMs: state.serverTotalMs,
      chunkCount: state.chunkCount,
      tokenEvents: state.tokenEvents,
      charCount: state.charCount,
      droppedHistory: state.droppedHistory,
      truncated: state.truncated,
      transport: "expo-fetch",
    };
  } catch (error) {
    if (error instanceof ApiError) {
      callbacks.onPhaseChange?.(error.isCancelled ? "cancelled" : "failed");
      throw error;
    }

    const networkConnected =
      wasCancelled || didTimeout ? null : await checkIsNetworkConnected();

    const mapped = mapNetworkThrowableToApiError(error, {
      didTimeout,
      wasCancelled,
      networkConnected,
      timeoutSeconds: Math.round(timeoutMs / 1000),
    });
    callbacks.onPhaseChange?.(mapped.isCancelled ? "cancelled" : "failed");
    throw mapped;
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", handleCallerAbort);

    if (reader) {
      await reader.cancel().catch(() => {});
      try {
        reader.releaseLock();
      } catch {
        // Ignore if already released
      }
    }

    if (activeStreamController === controller) {
      activeStreamController = null;
    }
  }
}
