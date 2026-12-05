import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import type { UploadFileDescriptor } from "@/types/api";
import { resolveLocalFileSize } from "@/utils/local-file";
import {
  OCR_MAX_FILE_BYTES,
  OCR_RECOMMENDED_MAX_DIMENSION,
  assessImageUploadCandidate,
  formatFileSize,
  getFileExtension,
} from "@/utils/media-validation";

export interface PreparedOcrImage {
  file: UploadFileDescriptor;
  width: number | null;
  height: number | null;
  size: number | null;
  wasOptimized: boolean;
}

export type PrepareImageResult =
  | ({ ok: true } & PreparedOcrImage)
  | { ok: false; error: string };

function buildJpegFilename(originalName: string): string {
  const ext = getFileExtension(originalName);
  const stem = (ext ? originalName.slice(0, -ext.length) : originalName) || "ocr-photo";
  return `${stem}.jpg`;
}

async function renderNormalizedJpeg(
  uri: string,
  maxDimension: number,
  compress: number,
): Promise<{ uri: string; width: number; height: number; size: number | null }> {
  const context = ImageManipulator.manipulate(uri, {
    maxWidth: maxDimension,
    maxHeight: maxDimension,
  });
  const rendered = await context.renderAsync();
  const saved = await rendered.saveAsync({
    compress,
    format: SaveFormat.JPEG,
  });

  const savedSize = resolveLocalFileSize(saved.uri, null);
  return {
    uri: saved.uri,
    width: saved.width,
    height: saved.height,
    size: savedSize,
  };
}

/**
 * Validates selected image and safely converts HEIC/oversize assets into OCR-ready JPEG <= 5 MB.
 * Keeps valid JPG/PNG/WEBP files <= 5 MB untouched to preserve original sharpness for OCR.
 */
export async function prepareImageForOcr(input: {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
}): Promise<PrepareImageResult> {
  const knownSize = resolveLocalFileSize(input.uri, input.fileSize);
  const assessment = assessImageUploadCandidate({
    uri: input.uri,
    fileName: input.fileName,
    mimeType: input.mimeType,
    fileSize: knownSize,
  });

  if (!assessment.ok) {
    return { ok: false, error: assessment.error };
  }

  const shouldForceNormalize =
    assessment.needsPreparation || assessment.fileSize === null;

  if (!shouldForceNormalize) {
    return {
      ok: true,
      file: {
        uri: input.uri,
        name: assessment.name,
        type: assessment.mimeType,
      },
      width: typeof input.width === "number" ? input.width : null,
      height: typeof input.height === "number" ? input.height : null,
      size: assessment.fileSize,
      wasOptimized: false,
    };
  }

  try {
    let pass = await renderNormalizedJpeg(
      input.uri,
      OCR_RECOMMENDED_MAX_DIMENSION,
      0.88,
    );

    if (pass.size !== null && pass.size > OCR_MAX_FILE_BYTES) {
      pass = await renderNormalizedJpeg(input.uri, 1600, 0.76);
    }

    if (pass.size !== null && pass.size > OCR_MAX_FILE_BYTES) {
      const sizeText = formatFileSize(pass.size) ?? "> 5 MB";
      return {
        ok: false,
        error: `Ảnh sau khi tối ưu (${sizeText}) vẫn vượt quá giới hạn 5 MB của máy chủ.`,
      };
    }

    return {
      ok: true,
      file: {
        uri: pass.uri,
        name: buildJpegFilename(assessment.name),
        type: "image/jpeg",
      },
      width: pass.width,
      height: pass.height,
      size: pass.size,
      wasOptimized: true,
    };
  } catch {
    return {
      ok: false,
      error:
        "Không thể chuẩn bị ảnh này sang định dạng OCR (JPG/PNG/WEBP). Hãy thử chọn ảnh khác.",
    };
  }
}
