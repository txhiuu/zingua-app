import type { ApiErrorBody, ApiErrorCode } from "@/types/api";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number | null;
  readonly userMessage: string;
  readonly isNetworkError: boolean;
  readonly isCancelled: boolean;
  readonly isTimeout: boolean;
  readonly retryable: boolean;

  constructor(options: {
    code: ApiErrorCode;
    status: number | null;
    userMessage: string;
    isNetworkError?: boolean;
    isCancelled?: boolean;
    isTimeout?: boolean;
    retryable?: boolean;
  }) {
    super(options.userMessage);
    this.name = "ApiError";
    this.code = options.code;
    this.status = options.status;
    this.userMessage = options.userMessage;
    this.isNetworkError = options.isNetworkError ?? false;
    this.isCancelled = options.isCancelled ?? false;
    this.isTimeout = options.isTimeout ?? false;
    this.retryable = options.retryable ?? true;
  }
}

const HTTP_STATUS_MAP: Record<
  number,
  { code: ApiErrorCode; fallbackMessage: string; retryable: boolean }
> = {
  400: {
    code: "BAD_REQUEST",
    fallbackMessage: "Yêu cầu không hợp lệ. Vui lòng kiểm tra lại dữ liệu.",
    retryable: false,
  },
  404: {
    code: "HTTP_ERROR",
    fallbackMessage: "Không tìm thấy tài nguyên hoặc tệp gốc trên máy chủ.",
    retryable: false,
  },
  409: {
    code: "CONFLICT",
    fallbackMessage: "Dữ liệu đã thay đổi ở nơi khác. Hãy tải lại trước khi thử lại.",
    retryable: false,
  },
  413: {
    code: "PAYLOAD_TOO_LARGE",
    fallbackMessage: "Nội dung hoặc tệp gửi lên vượt quá dung lượng cho phép.",
    retryable: false,
  },
  415: {
    code: "UNSUPPORTED_MEDIA_TYPE",
    fallbackMessage: "Định dạng tệp hoặc nội dung không được hỗ trợ.",
    retryable: false,
  },
  422: {
    code: "UNPROCESSABLE_ENTITY",
    fallbackMessage: "Không thể xử lý nội dung đầu vào. Vui lòng kiểm tra lại.",
    retryable: false,
  },
  429: {
    code: "TOO_MANY_REQUESTS",
    fallbackMessage: "AI đang xử lý một yêu cầu khác. Vui lòng đợi giây lát rồi thử lại.",
    retryable: true,
  },
  500: {
    code: "INTERNAL_SERVER_ERROR",
    fallbackMessage: "Máy chủ Backend gặp lỗi nội bộ. Vui lòng thử lại sau.",
    retryable: true,
  },
  502: {
    code: "BAD_GATEWAY",
    fallbackMessage: "Không thể nhận phản hồi hợp lệ từ Ollama qua Backend.",
    retryable: true,
  },
  503: {
    code: "SERVICE_UNAVAILABLE",
    fallbackMessage: "Dịch vụ AI hoặc Backend tạm thời chưa sẵn sàng. Kiểm tra Ollama đang chạy.",
    retryable: true,
  },
  504: {
    code: "GATEWAY_TIMEOUT",
    fallbackMessage: "AI local xử lý quá lâu (hết thời gian chờ). Thử nội dung ngắn hơn hoặc thử lại.",
    retryable: true,
  },
};

/**
 * Strips potentially noisy/internal error shapes and returns a clean Vietnamese user message.
 */
export function sanitizeServerMessage(
  rawMessage: unknown,
  fallback: string,
): string {
  if (typeof rawMessage !== "string") return fallback;
  const trimmed = rawMessage.trim();
  if (!trimmed || trimmed.length > 300) return fallback;
  if (/\bat\s+\S+\s*\(|SyntaxError|ReferenceError|TypeError|Mongo\w*Error/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export function mapHttpStatusToApiError(
  status: number,
  body?: ApiErrorBody | null,
): ApiError {
  const mapped = HTTP_STATUS_MAP[status];
  if (mapped) {
    return new ApiError({
      code: mapped.code,
      status,
      userMessage: sanitizeServerMessage(body?.message, mapped.fallbackMessage),
      retryable: mapped.retryable,
    });
  }

  return new ApiError({
    code: "HTTP_ERROR",
    status,
    userMessage: sanitizeServerMessage(
      body?.message,
      `Máy chủ trả về lỗi HTTP ${status}. Vui lòng thử lại.`,
    ),
    retryable: status >= 500,
  });
}

export function mapNetworkThrowableToApiError(
  error: unknown,
  options: {
    didTimeout?: boolean;
    wasCancelled?: boolean;
    networkConnected?: boolean | null;
    timeoutSeconds?: number;
  } = {},
): ApiError {
  if (error instanceof ApiError) {
    return error;
  }

  if (options.wasCancelled) {
    return new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Yêu cầu đã được hủy.",
      isCancelled: true,
      retryable: true,
    });
  }

  if (options.didTimeout) {
    const secondsLabel = options.timeoutSeconds
      ? ` sau ${options.timeoutSeconds} giây`
      : "";
    return new ApiError({
      code: "TIMEOUT",
      status: null,
      userMessage: `Hết thời gian chờ phản hồi từ máy chủ${secondsLabel}. Model chạy CPU có thể đang bận; vui lòng thử lại.`,
      isNetworkError: true,
      isTimeout: true,
      retryable: true,
    });
  }

  const rawMsg = error instanceof Error ? error.message.toLowerCase() : "";

  if (error instanceof Error && error.name === "AbortError") {
    return new ApiError({
      code: "CANCELLED",
      status: null,
      userMessage: "Yêu cầu đã được hủy.",
      isCancelled: true,
      retryable: true,
    });
  }

  if (options.networkConnected === false) {
    return new ApiError({
      code: "NETWORK_UNAVAILABLE",
      status: null,
      userMessage:
        "Thiết bị chưa kết nối mạng Wi-Fi hoặc dữ liệu di động. Hãy bật Wi-Fi cùng mạng với máy chạy Backend.",
      isNetworkError: true,
      retryable: true,
    });
  }

  if (
    rawMsg.includes("invalid url") ||
    rawMsg.includes("malformed url") ||
    rawMsg.includes("enotfound") ||
    rawMsg.includes("dns") ||
    rawMsg.includes("resolve host")
  ) {
    return new ApiError({
      code: "INVALID_URL",
      status: null,
      userMessage:
        "Địa chỉ máy chủ Backend không hợp lệ hoặc không phân giải được. Kiểm tra lại Base URL trong Cài đặt.",
      isNetworkError: true,
      retryable: true,
    });
  }

  if (
    rawMsg.includes("econnrefused") ||
    rawMsg.includes("econnreset") ||
    rawMsg.includes("connection refused") ||
    rawMsg.includes("failed to connect") ||
    rawMsg.includes("network request failed") ||
    rawMsg.includes("fetch")
  ) {
    return new ApiError({
      code: "CONNECTION_REFUSED",
      status: null,
      userMessage:
        "Không thể kết nối tới Backend (máy chủ từ chối kết nối hoặc ngắt đột ngột). Kiểm tra Backend cổng 5001, Firewall Windows và IP LAN.",
      isNetworkError: true,
      retryable: true,
    });
  }

  return new ApiError({
    code: "NETWORK_UNAVAILABLE",
    status: null,
    userMessage:
      "Không thể kết nối tới máy chủ Backend. Kiểm tra mạng Wi-Fi, IP LAN và trạng thái server.",
    isNetworkError: true,
    retryable: true,
  });
}
