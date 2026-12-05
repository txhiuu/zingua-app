import { File, Paths } from "expo-file-system";
import * as Network from "expo-network";
import * as Sharing from "expo-sharing";

import {
  DOCUMENT_TRANSLATION_TIMEOUT_MS,
  apiRequest,
  resolveEndpoint,
  type UploadProgressInfo,
} from "@/services/api-client";
import {
  ApiError,
  mapHttpStatusToApiError,
  mapNetworkThrowableToApiError,
} from "@/services/api-errors";
import type {
  ApiErrorBody,
  DocumentStreamEvent,
  TranslateDocumentData,
  TranslateDocumentRequest,
  TranslateDocumentResponse,
} from "@/types/api";
import { NdjsonLineParser } from "@/utils/ndjson";

export const DOCUMENT_DOWNLOAD_TIMEOUT_MS = 120_000;
export const DOCUMENT_STREAM_IDLE_TIMEOUT_MS = 150_000;

export interface TranslateDocumentOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onUploadProgress?: (progress: UploadProgressInfo) => void;
}

export interface StreamDocumentCallbacks {
  onUploadProgress?: (progress: UploadProgressInfo) => void;
  onEvent?: (event: DocumentStreamEvent) => void;
}

export interface DownloadedDocumentResult {
  uri: string;
  fileName: string;
  mimeType: string;
  size: number;
  uti: string;
}

export interface DownloadTranslatedDocumentOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (progress: {
    bytesWritten: number;
    totalBytes: number;
    percent: number | null;
  }) => void;
}

export async function translateDocument(
  payload: TranslateDocumentRequest,
  options: TranslateDocumentOptions = {},
): Promise<TranslateDocumentResponse> {
  const formData = new FormData();
  formData.append("file", {
    uri: payload.file.uri,
    name: payload.file.name,
    type: payload.file.type,
  } as unknown as Blob);
  formData.append("sourceLanguage", payload.sourceLanguage ?? "auto");
  formData.append("targetLanguage", payload.targetLanguage);

  const response = await apiRequest<TranslateDocumentResponse>(
    "/api/translations/document",
    {
      method: "POST",
      body: formData,
      signal: options.signal,
      timeoutMs: options.timeoutMs ?? DOCUMENT_TRANSLATION_TIMEOUT_MS,
      onUploadProgress: options.onUploadProgress,
    },
  );

  if (
    response?.success !== true ||
    !response.data ||
    typeof response.data.translatedText !== "string"
  ) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: 200,
      userMessage: "Phản hồi dịch tài liệu từ Backend không đúng định dạng.",
      retryable: true,
    });
  }

  return response;
}

async function checkIsNetworkConnected(): Promise<boolean | null> {
  try {
    const state = await Network.getNetworkStateAsync();
    return typeof state.isConnected === "boolean" ? state.isConnected : null;
  } catch {
    return null;
  }
}

/**
 * Streams document upload + progressive chunk translation via NDJSON over XMLHttpRequest.
 * Supports real upload byte progress, page OCR status, live chunk emission, and true cancellation.
 */
export async function streamDocumentTranslation(
  payload: TranslateDocumentRequest,
  callbacks: StreamDocumentCallbacks = {},
  options: { signal?: AbortSignal; idleTimeoutMs?: number } = {},
): Promise<TranslateDocumentData> {
  const { signal: callerSignal, idleTimeoutMs = DOCUMENT_STREAM_IDLE_TIMEOUT_MS } =
    options;

  if (callerSignal?.aborted) {
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Đã hủy dịch tài liệu.",
      isCancelled: true,
      retryable: true,
    });
  }

  const url = await resolveEndpoint("/api/translations/document/stream");
  const formData = new FormData();
  formData.append("file", {
    uri: payload.file.uri,
    name: payload.file.name,
    type: payload.file.type,
  } as unknown as Blob);
  formData.append("sourceLanguage", payload.sourceLanguage ?? "auto");
  formData.append("targetLanguage", payload.targetLanguage);

  return new Promise<TranslateDocumentData>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const parser = new NdjsonLineParser<DocumentStreamEvent>();
    let lastIndex = 0;
    let lastLoaded = 0;
    let lastTotal = 0;
    let settled = false;
    let didTimeout = false;
    let wasCancelled = false;
    let finalData: TranslateDocumentData | null = null;
    let watchdogId: ReturnType<typeof setTimeout> | null = null;

    const clearWatchdog = () => {
      if (watchdogId !== null) {
        clearTimeout(watchdogId);
        watchdogId = null;
      }
    };

    const resetWatchdog = () => {
      clearWatchdog();
      watchdogId = setTimeout(() => {
        didTimeout = true;
        try {
          xhr.abort();
        } catch {
          // Ignore abort errors
        }
      }, idleTimeoutMs);
    };

    const cleanup = () => {
      clearWatchdog();
      callerSignal?.removeEventListener("abort", handleCallerAbort);
    };

    const fail = (error: ApiError) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error);
    };

    const succeed = (data: TranslateDocumentData) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(data);
    };

    function handleCallerAbort() {
      wasCancelled = true;
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors
      }
    }

    callerSignal?.addEventListener("abort", handleCallerAbort);
    resetWatchdog();

    const processIncomingEvents = (events: DocumentStreamEvent[]) => {
      for (const ev of events) {
        resetWatchdog();
        if (ev.type === "error") {
          const status = typeof ev.status === "number" ? ev.status : 502;
          throw mapHttpStatusToApiError(status, {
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
    xhr.setRequestHeader("Accept", "application/x-ndjson");

    if (xhr.upload) {
      xhr.upload.onprogress = (event) => {
        resetWatchdog();
        if (typeof event.loaded === "number" && event.loaded >= 0) {
          lastLoaded = event.loaded;
        }
        if (event.lengthComputable && event.total > 0) {
          lastTotal = event.total;
          const percent = Math.min(
            100,
            Math.max(0, Math.round((event.loaded / event.total) * 100)),
          );
          callbacks.onUploadProgress?.({
            loaded: event.loaded,
            total: event.total,
            percent,
          });
        } else if (lastLoaded > 0) {
          callbacks.onUploadProgress?.({
            loaded: lastLoaded,
            total: 0,
            percent: null,
          });
        }
      };

      xhr.upload.onload = () => {
        resetWatchdog();
        const total = lastTotal > 0 ? lastTotal : lastLoaded;
        callbacks.onUploadProgress?.({
          loaded: total,
          total,
          percent: 100,
        });
      };
    }

    xhr.onprogress = () => {
      if (settled || xhr.status < 200 || xhr.status >= 300) return;
      const responseText = xhr.responseText ?? "";
      if (responseText.length <= lastIndex) return;
      const delta = responseText.slice(lastIndex);
      lastIndex = responseText.length;

      try {
        const events = parser.pushText(delta);
        processIncomingEvents(events);
      } catch (err) {
        try {
          xhr.abort();
        } catch {
          // Ignore
        }
        fail(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage:
                  err instanceof Error
                    ? err.message
                    : "Lỗi đọc dữ liệu phản hồi từng phần.",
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
          const tail = responseText.slice(lastIndex);
          lastIndex = responseText.length;
          processIncomingEvents(parser.pushText(tail));
        }
        processIncomingEvents(parser.flush());

        if (!finalData) {
          fail(
            new ApiError({
              code: "BAD_GATEWAY",
              status: xhr.status,
              userMessage:
                "Kết nối dịch tài liệu kết thúc trước khi nhận đủ toàn bộ phân đoạn.",
              retryable: true,
            }),
          );
          return;
        }

        succeed(finalData);
      } catch (err) {
        fail(
          err instanceof ApiError
            ? err
            : new ApiError({
                code: "INVALID_JSON",
                status: xhr.status,
                userMessage:
                  err instanceof Error
                    ? err.message
                    : "Không thể hoàn tất đọc dữ liệu tài liệu dịch.",
                retryable: true,
              }),
        );
      }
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
            timeoutSeconds: Math.round(idleTimeoutMs / 1000),
          }),
        );
      })();
    };

    xhr.onabort = () => {
      fail(
        mapNetworkThrowableToApiError(new Error("Aborted"), {
          didTimeout,
          wasCancelled: wasCancelled || !didTimeout,
          networkConnected: null,
          timeoutSeconds: Math.round(idleTimeoutMs / 1000),
        }),
      );
    };

    xhr.send(formData as unknown as XMLHttpRequestBodyInit);
  });
}

export async function getDocumentDownloadUrl(
  historyId: string,
): Promise<string> {
  return resolveEndpoint(
    `/api/translations/document/${encodeURIComponent(historyId)}/download`,
  );
}

function buildSafeTranslatedFilename(
  originalName: string,
  historyId: string,
): {
  downloadName: string;
  extension: ".pdf" | ".docx";
  mimeType: string;
  uti: string;
} {
  const sanitizedBase = originalName
    .trim()
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_");
  const isPdf = sanitizedBase.toLowerCase().endsWith(".pdf");
  const extension: ".pdf" | ".docx" = isPdf ? ".pdf" : ".docx";
  const rawStem = sanitizedBase.replace(/\.(pdf|docx)$/i, "") || "document";
  const safeStem = rawStem.slice(0, 64);
  const shortId = historyId.replace(/[^a-zA-Z0-9_-]/g, "").slice(-8) || "file";

  return {
    downloadName: `${safeStem}-translated-${shortId}${extension}`,
    extension,
    mimeType: isPdf
      ? "application/pdf"
      : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    uti: isPdf
      ? "com.adobe.pdf"
      : "org.openxmlformats.wordprocessingml.document",
  };
}

function parseHttpStatusFromError(error: unknown): number | null {
  if (!(error instanceof Error)) return null;
  const match = error.message.match(/\b(400|404|409|413|415|422|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

function mapDownloadHttpStatusError(
  status: number,
  extension: ".pdf" | ".docx",
): ApiError {
  if (status === 404) {
    return new ApiError({
      code: "HTTP_ERROR",
      status: 404,
      userMessage:
        "Không còn file gốc trên Backend để xuất bản dịch. Hãy tải lên và dịch lại tài liệu.",
      retryable: false,
    });
  }
  if (status === 409) {
    return new ApiError({
      code: "CONFLICT",
      status: 409,
      userMessage:
        "Tài liệu DOCX có cấu trúc phức tạp hoặc Track Changes nên không thể giữ nguyên định dạng tự động. Bạn vẫn có thể sao chép toàn bộ bản dịch văn bản.",
      retryable: false,
    });
  }
  if (status === 500 && extension === ".pdf") {
    return new ApiError({
      code: "INTERNAL_SERVER_ERROR",
      status: 500,
      userMessage:
        "Backend chưa thể xuất file PDF dịch (tính năng xuất PDF cần Chromium trên máy chủ). Bạn vẫn có thể sao chép bản dịch văn bản.",
      retryable: true,
    });
  }
  return mapHttpStatusToApiError(status, null);
}

export async function downloadTranslatedDocument(
  historyId: string,
  originalFileName: string,
  options: DownloadTranslatedDocumentOptions = {},
): Promise<DownloadedDocumentResult> {
  if (!historyId?.trim()) {
    throw new ApiError({
      code: "BAD_REQUEST",
      status: null,
      userMessage: "Thiếu mã lịch sử tài liệu để tải bản dịch.",
      retryable: false,
    });
  }

  const downloadUrl = await getDocumentDownloadUrl(historyId);
  const { downloadName, extension, mimeType, uti } = buildSafeTranslatedFilename(
    originalFileName,
    historyId,
  );
  const destinationFile = new File(Paths.cache, downloadName);

  const timeoutMs = options.timeoutMs ?? DOCUMENT_DOWNLOAD_TIMEOUT_MS;
  const controller = new AbortController();
  let didTimeout = false;
  let wasCancelled = false;

  const handleCallerAbort = () => {
    wasCancelled = true;
    controller.abort();
  };

  if (options.signal?.aborted) {
    throw new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Đã hủy tải tài liệu dịch.",
      isCancelled: true,
      retryable: true,
    });
  }

  options.signal?.addEventListener("abort", handleCallerAbort);
  const timeoutId = setTimeout(() => {
    didTimeout = true;
    controller.abort();
  }, timeoutMs);

  try {
    const resultFile = await File.downloadFileAsync(downloadUrl, destinationFile, {
      idempotent: true,
      signal: controller.signal,
      onProgress: (progress) => {
        if (!options.onProgress) return;
        const percent =
          progress.totalBytes > 0
            ? Math.min(
                100,
                Math.max(
                  0,
                  Math.round((progress.bytesWritten / progress.totalBytes) * 100),
                ),
              )
            : null;
        options.onProgress({
          bytesWritten: progress.bytesWritten,
          totalBytes: progress.totalBytes,
          percent,
        });
      },
    });

    if (!resultFile.exists || resultFile.size <= 0) {
      throw new ApiError({
        code: "UNEXPECTED_RESPONSE",
        status: null,
        userMessage: "Tệp tải về bị trống hoặc không thể đọc trên thiết bị.",
        retryable: true,
      });
    }

    return {
      uri: resultFile.uri,
      fileName: downloadName,
      mimeType,
      size: resultFile.size,
      uti,
    };
  } catch (error) {
    try {
      if (destinationFile.exists && destinationFile.size === 0) {
        destinationFile.delete();
      }
    } catch {
      // Ignore cleanup failures
    }

    if (error instanceof ApiError) {
      throw error;
    }

    const httpStatus = parseHttpStatusFromError(error);
    if (httpStatus !== null) {
      throw mapDownloadHttpStatusError(httpStatus, extension);
    }

    throw mapNetworkThrowableToApiError(error, {
      didTimeout,
      wasCancelled,
      timeoutSeconds: Math.round(timeoutMs / 1000),
    });
  } finally {
    clearTimeout(timeoutId);
    options.signal?.removeEventListener("abort", handleCallerAbort);
  }
}

export async function shareDownloadedDocument(
  downloaded: DownloadedDocumentResult,
): Promise<void> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: null,
      userMessage: "Thiết bị hiện không hỗ trợ hộp thoại chia sẻ/lưu tệp.",
      retryable: false,
    });
  }

  await Sharing.shareAsync(downloaded.uri, {
    mimeType: downloaded.mimeType,
    UTI: downloaded.uti,
    dialogTitle: `Lưu hoặc chia sẻ ${downloaded.fileName}`,
  });
}
