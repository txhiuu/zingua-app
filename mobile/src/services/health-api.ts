import { apiRequestWithMeta } from "@/services/api-client";
import { ApiError } from "@/services/api-errors";
import type { HealthCheckResult, HealthResponse } from "@/types/api";

const HEALTH_CHECK_TIMEOUT_MS = 10_000;

export async function checkBackendHealth(options: {
  baseUrl?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
} = {}): Promise<HealthCheckResult> {
  const result = await apiRequestWithMeta<HealthResponse>("/api/health", {
    method: "GET",
    baseUrl: options.baseUrl,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? HEALTH_CHECK_TIMEOUT_MS,
  });

  if (result.data?.success !== true) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: result.status,
      userMessage:
        "Phản hồi từ /api/health không hợp lệ (thiếu success: true). Hãy kiểm tra đúng Backend Zingua ở cổng 5001.",
      retryable: true,
    });
  }

  return {
    data: result.data,
    httpStatus: result.status,
    elapsedMs: result.elapsedMs,
    checkedAt: new Date().toISOString(),
    baseUrl: result.url.replace(/\/api\/health$/, ""),
  };
}
