import { apiRequest } from "@/services/api-client";
import { ApiError } from "@/services/api-errors";
import type {
  DeleteHistoryResponse,
  GetHistoryResponse,
  HistoryMutationResponse,
  RestoreHistoryRequest,
  SaveHistoryEditRequest,
} from "@/types/api";

export async function getTranslationHistory(
  options: { signal?: AbortSignal } = {},
): Promise<GetHistoryResponse> {
  const response = await apiRequest<GetHistoryResponse>("/api/history", {
    method: "GET",
    signal: options.signal,
  });

  if (response?.success !== true || !Array.isArray(response.data)) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: 200,
      userMessage: "Dữ liệu lịch sử dịch trả về từ Backend không hợp lệ.",
      retryable: true,
    });
  }

  return response;
}

export async function deleteHistoryItem(
  id: string,
  options: { signal?: AbortSignal } = {},
): Promise<DeleteHistoryResponse> {
  return apiRequest<DeleteHistoryResponse>(
    `/api/history/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      signal: options.signal,
    },
  );
}

export async function clearAllTranslationHistory(
  options: { signal?: AbortSignal } = {},
): Promise<DeleteHistoryResponse> {
  return apiRequest<DeleteHistoryResponse>("/api/history", {
    method: "DELETE",
    signal: options.signal,
  });
}

export async function saveHistoryEdit(
  id: string,
  payload: SaveHistoryEditRequest,
  options: { signal?: AbortSignal } = {},
): Promise<HistoryMutationResponse> {
  return apiRequest<HistoryMutationResponse>(
    `/api/history/${encodeURIComponent(id)}/content`,
    {
      method: "PATCH",
      body: payload,
      signal: options.signal,
    },
  );
}

export async function restoreHistoryTranslation(
  id: string,
  payload: RestoreHistoryRequest,
  options: { signal?: AbortSignal } = {},
): Promise<HistoryMutationResponse> {
  return apiRequest<HistoryMutationResponse>(
    `/api/history/${encodeURIComponent(id)}/restore`,
    {
      method: "POST",
      body: payload,
      signal: options.signal,
    },
  );
}
