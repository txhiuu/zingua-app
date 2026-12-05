import * as Network from "expo-network";
import { fetch as expoFetch } from "expo/fetch";

import {
  ApiError,
  mapHttpStatusToApiError,
  mapNetworkThrowableToApiError,
} from "@/services/api-errors";
import type { ApiErrorBody } from "@/types/api";
import {
  resolveEffectiveApiBaseUrl,
  validateAndNormalizeBaseUrl,
} from "@/utils/storage";
import { buildApiEndpoint } from "@/utils/url";

export const DEFAULT_API_TIMEOUT_MS = 30_000;
export const AI_TRANSLATION_TIMEOUT_MS = 135_000;
export const DOCUMENT_TRANSLATION_TIMEOUT_MS = 260_000;

export interface UploadProgressInfo {
  loaded: number;
  total: number;
  percent: number | null;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
  baseUrl?: string;
  onUploadProgress?: (progress: UploadProgressInfo) => void;
}

export interface ApiRawResult<TData> {
  data: TData;
  status: number;
  elapsedMs: number;
  url: string;
}

function isFormDataBody(body: unknown): body is FormData {
  return typeof FormData !== "undefined" && body instanceof FormData;
}

async function resolveEndpoint(
  path: string,
  explicitBaseUrl?: string,
): Promise<string> {
  if (explicitBaseUrl !== undefined) {
    const validated = validateAndNormalizeBaseUrl(explicitBaseUrl);
    if (!validated.ok) {
      throw new ApiError({
        code: "INVALID_URL",
        status: null,
        userMessage: validated.error,
        isNetworkError: true,
        retryable: true,
      });
    }
    return buildApiEndpoint(validated.url, path);
  }

  const resolved = await resolveEffectiveApiBaseUrl();
  if (!resolved.baseUrl) {
    throw new ApiError({
      code: "INVALID_URL",
      status: null,
      userMessage:
        resolved.configError ??
        "Chưa cấu hình URL máy chủ Backend. Hãy thiết lập trong Cài đặt.",
      isNetworkError: true,
      retryable: true,
    });
  }

  return buildApiEndpoint(resolved.baseUrl, path);
}

async function checkIsNetworkConnected(): Promise<boolean | null> {
  try {
    const state = await Network.getNetworkStateAsync();
    if (typeof state.isConnected === "boolean") {
      return state.isConnected;
    }
    return null;
  } catch {
    return null;
  }
}

async function multipartRequestWithMeta<TResponse>(
  url: string,
  options: {
    method: NonNullable<ApiRequestOptions["method"]>;
    formData: FormData;
    headers: Record<string, string>;
    signal?: AbortSignal;
    timeoutMs: number;
    onUploadProgress?: (progress: UploadProgressInfo) => void;
  },
): Promise<ApiRawResult<TResponse>> {
  const { method, formData, headers, signal: callerSignal, timeoutMs, onUploadProgress } =
    options;

  if (callerSignal?.aborted) {
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Yêu cầu đã được hủy.",
      isCancelled: true,
      retryable: true,
    });
  }

  return new Promise<ApiRawResult<TResponse>>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const startedAt = Date.now();
    let settled = false;
    let didTimeout = false;
    let wasCancelled = false;
    let lastLoaded = 0;
    let lastTotal = 0;

    let timeoutId: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
        timeoutId = null;
      }
      callerSignal?.removeEventListener("abort", handleCallerAbort);
    };

    const fail = (error: ApiError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const succeed = (result: ApiRawResult<TResponse>) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    function handleCallerAbort() {
      wasCancelled = true;
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors after cleanup
      }
    }

    callerSignal?.addEventListener("abort", handleCallerAbort);

    timeoutId = setTimeout(() => {
      didTimeout = true;
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors on timeout
      }
    }, timeoutMs);

    xhr.open(method, url);
    xhr.timeout = timeoutMs;

    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === "content-type") continue;
      xhr.setRequestHeader(key, value);
    }

    if (xhr.upload) {
      xhr.upload.onprogress = (event) => {
        if (typeof event.loaded === "number" && event.loaded >= 0) {
          lastLoaded = event.loaded;
        }
        if (event.lengthComputable && event.total > 0) {
          lastTotal = event.total;
          const percent = Math.min(
            100,
            Math.max(0, Math.round((event.loaded / event.total) * 100)),
          );
          onUploadProgress?.({
            loaded: event.loaded,
            total: event.total,
            percent,
          });
        } else if (lastLoaded > 0) {
          onUploadProgress?.({
            loaded: lastLoaded,
            total: 0,
            percent: null,
          });
        }
      };

      xhr.upload.onload = () => {
        if (onUploadProgress) {
          const total = lastTotal > 0 ? lastTotal : lastLoaded;
          onUploadProgress({
            loaded: total,
            total,
            percent: 100,
          });
        }
      };
    }

    xhr.onload = () => {
      const elapsedMs = Date.now() - startedAt;
      const rawText = typeof xhr.responseText === "string" ? xhr.responseText : "";

      let parsed: unknown = null;
      let validJson = false;

      if (rawText.trim()) {
        try {
          parsed = JSON.parse(rawText);
          validJson = true;
        } catch {
          validJson = false;
        }
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        const errorBody =
          validJson && parsed && typeof parsed === "object"
            ? (parsed as ApiErrorBody)
            : null;
        fail(mapHttpStatusToApiError(xhr.status, errorBody));
        return;
      }

      if (!validJson || parsed === null || typeof parsed !== "object") {
        fail(
          new ApiError({
            code: "INVALID_JSON",
            status: xhr.status,
            userMessage:
              "Máy chủ phản hồi không đúng định dạng JSON. Kiểm tra lại địa chỉ Backend Zingua.",
            retryable: true,
          }),
        );
        return;
      }

      succeed({
        data: parsed as TResponse,
        status: xhr.status,
        elapsedMs,
        url,
      });
    };

    xhr.onerror = () => {
      void (async () => {
        const networkConnected =
          wasCancelled || didTimeout ? null : await checkIsNetworkConnected();
        fail(
          mapNetworkThrowableToApiError(new TypeError("Network request failed"), {
            didTimeout,
            wasCancelled,
            networkConnected,
            timeoutSeconds: Math.round(timeoutMs / 1000),
          }),
        );
      })();
    };

    xhr.ontimeout = () => {
      didTimeout = true;
      fail(
        mapNetworkThrowableToApiError(new Error("Request timeout"), {
          didTimeout: true,
          wasCancelled: false,
          networkConnected: null,
          timeoutSeconds: Math.round(timeoutMs / 1000),
        }),
      );
    };

    xhr.onabort = () => {
      fail(
        mapNetworkThrowableToApiError(new Error("Aborted"), {
          didTimeout,
          wasCancelled: wasCancelled || !didTimeout,
          networkConnected: null,
          timeoutSeconds: Math.round(timeoutMs / 1000),
        }),
      );
    };

    xhr.send(formData as unknown as XMLHttpRequestBodyInit);
  });
}

export async function apiRequestWithMeta<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<ApiRawResult<TResponse>> {
  const {
    method = "GET",
    body,
    headers: customHeaders = {},
    signal: callerSignal,
    timeoutMs = DEFAULT_API_TIMEOUT_MS,
    baseUrl,
    onUploadProgress,
  } = options;

  if (callerSignal?.aborted) {
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Yêu cầu đã được hủy.",
      isCancelled: true,
      retryable: true,
    });
  }

  const url = await resolveEndpoint(path, baseUrl);
  const isMultipart = isFormDataBody(body);

  if (isMultipart) {
    return multipartRequestWithMeta<TResponse>(url, {
      method,
      formData: body,
      headers: {
        Accept: "application/json",
        ...customHeaders,
      },
      signal: callerSignal,
      timeoutMs,
      onUploadProgress,
    });
  }

  const controller = new AbortController();
  let didTimeout = false;
  let wasCancelled = false;

  const handleCallerAbort = () => {
    wasCancelled = true;
    controller.abort();
  };

  callerSignal?.addEventListener("abort", handleCallerAbort);

  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  const headers: Record<string, string> = {
    Accept: "application/json",
    ...customHeaders,
  };

  let serializedBody: BodyInit | null | undefined;
  if (body !== undefined && body !== null) {
    if (typeof body === "string") {
      headers["Content-Type"] ??= "application/json";
      serializedBody = body;
    } else {
      headers["Content-Type"] ??= "application/json";
      serializedBody = JSON.stringify(body);
    }
  }

  const startedAt = Date.now();

  try {
    const response = await expoFetch(url, {
      method,
      headers,
      body: serializedBody,
      signal: controller.signal,
    });

    const elapsedMs = Date.now() - startedAt;
    const rawText = await response.text();

    let parsed: unknown = null;
    let validJson = false;

    if (rawText.trim()) {
      try {
        parsed = JSON.parse(rawText);
        validJson = true;
      } catch {
        validJson = false;
      }
    }

    if (!response.ok) {
      const errorBody =
        validJson && parsed && typeof parsed === "object"
          ? (parsed as ApiErrorBody)
          : null;
      throw mapHttpStatusToApiError(response.status, errorBody);
    }

    if (!validJson || parsed === null || typeof parsed !== "object") {
      throw new ApiError({
        code: "INVALID_JSON",
        status: response.status,
        userMessage:
          "Máy chủ phản hồi không đúng định dạng JSON. Kiểm tra lại địa chỉ Backend Zingua.",
        retryable: true,
      });
    }

    return {
      data: parsed as TResponse,
      status: response.status,
      elapsedMs,
      url,
    };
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
      timeoutSeconds: Math.round(timeoutMs / 1000),
    });
  } finally {
    clearTimeout(timeoutId);
    callerSignal?.removeEventListener("abort", handleCallerAbort);
  }
}

export async function apiRequest<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  const result = await apiRequestWithMeta<TResponse>(path, options);
  return result.data;
}

export { resolveEndpoint };
