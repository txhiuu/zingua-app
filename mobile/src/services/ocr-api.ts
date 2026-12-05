import {
  apiRequest,
  type UploadProgressInfo,
} from "@/services/api-client";
import { ApiError } from "@/services/api-errors";
import type { OcrResponse, UploadFileDescriptor } from "@/types/api";

export const OCR_TIMEOUT_MS = 120_000;

export interface SubmitImageOcrOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
  onUploadProgress?: (progress: UploadProgressInfo) => void;
}

export async function submitImageOcr(
  image: UploadFileDescriptor,
  options: SubmitImageOcrOptions = {},
): Promise<OcrResponse> {
  const formData = new FormData();
  formData.append("image", {
    uri: image.uri,
    name: image.name,
    type: image.type,
  } as unknown as Blob);

  const response = await apiRequest<OcrResponse>("/api/ocr", {
    method: "POST",
    body: formData,
    signal: options.signal,
    timeoutMs: options.timeoutMs ?? OCR_TIMEOUT_MS,
    onUploadProgress: options.onUploadProgress,
  });

  if (
    response?.success !== true ||
    typeof response.data?.extractedText !== "string"
  ) {
    throw new ApiError({
      code: "UNEXPECTED_RESPONSE",
      status: 200,
      userMessage: "Phản hồi OCR từ Backend không hợp lệ.",
      retryable: true,
    });
  }

  return response;
}
