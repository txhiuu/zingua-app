import type { UploadFileDescriptor } from "@/types/api";

export const OCR_MAX_FILE_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MAX_FILE_BYTES = 20 * 1024 * 1024;
export const OCR_RECOMMENDED_MAX_DIMENSION = 2200;

export const DOCUMENT_PICKER_MIME_TYPES = [
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

const DIRECT_IMAGE_MIME_BY_EXT: Record<
  string,
  "image/jpeg" | "image/png" | "image/webp"
> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
};

const DIRECT_IMAGE_EXT_BY_MIME: Record<string, ".jpg" | ".png" | ".webp"> = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
};

const CONVERTIBLE_IMAGE_EXTENSIONS = new Set([
  ".heic",
  ".heif",
  ".bmp",
  ".tif",
  ".tiff",
]);

const CONVERTIBLE_IMAGE_MIMES = new Set([
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
  "image/bmp",
  "image/x-ms-bmp",
  "image/tiff",
  "image/x-tiff",
]);

const UNSUPPORTED_IMAGE_EXTENSIONS = new Set([
  ".gif",
  ".svg",
  ".avif",
  ".raw",
  ".cr2",
  ".nef",
  ".dng",
]);

const DOCX_MIME =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const PDF_MIME = "application/pdf";

const GENERIC_BINARY_MIMES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
]);

export function formatFileSize(bytes: number | null | undefined): string | null {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return null;
  }
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    const kb = (bytes / 1024).toFixed(1).replace(/\.0$/, "");
    return `${kb} KB`;
  }
  const mb = (bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, "");
  return `${mb} MB`;
}

export function getFileExtension(fileNameOrUri: string | null | undefined): string {
  if (!fileNameOrUri || typeof fileNameOrUri !== "string") return "";
  const cleaned = fileNameOrUri.split("#")[0]?.split("?")[0]?.trim() ?? "";
  if (!cleaned) return "";
  const lastSlash = Math.max(cleaned.lastIndexOf("/"), cleaned.lastIndexOf("\\"));
  const baseName = lastSlash >= 0 ? cleaned.slice(lastSlash + 1) : cleaned;
  const dotIndex = baseName.lastIndexOf(".");
  if (dotIndex <= 0 || dotIndex === baseName.length - 1) return "";
  return baseName.slice(dotIndex).toLowerCase();
}

export function extractBaseFileName(
  fileName: string | null | undefined,
  uri: string | null | undefined,
  fallbackName: string,
): string {
  const fromName = typeof fileName === "string" ? fileName.trim() : "";
  if (fromName) {
    return fromName.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_");
  }
  const fromUri = typeof uri === "string" ? uri.split("#")[0]?.split("?")[0] ?? "" : "";
  const lastSlash = Math.max(fromUri.lastIndexOf("/"), fromUri.lastIndexOf("\\"));
  const segment = lastSlash >= 0 ? fromUri.slice(lastSlash + 1).trim() : fromUri.trim();
  if (segment) {
    try {
      return decodeURIComponent(segment).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_");
    } catch {
      return segment.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "_");
    }
  }
  return fallbackName;
}

export function normalizeMimeType(mimeType: string | null | undefined): string {
  if (!mimeType || typeof mimeType !== "string") return "";
  return mimeType.split(";")[0]?.trim().toLowerCase() ?? "";
}

export function computeOcrTargetDimensions(
  width: number | null | undefined,
  height: number | null | undefined,
  maxLongSide = OCR_RECOMMENDED_MAX_DIMENSION,
): { width: number; height: number } | null {
  if (
    typeof width !== "number" ||
    typeof height !== "number" ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }

  const longest = Math.max(width, height);
  if (longest <= maxLongSide) {
    return null;
  }

  const scale = maxLongSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type ImageCandidateAssessment =
  | {
      ok: true;
      needsPreparation: boolean;
      reason: "none" | "convert_format" | "resize_or_compress";
      name: string;
      mimeType: string;
      extension: string;
      fileSize: number | null;
    }
  | {
      ok: false;
      error: string;
    };

export function assessImageUploadCandidate(input: {
  uri?: string | null;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
}): ImageCandidateAssessment {
  const uri = typeof input.uri === "string" ? input.uri.trim() : "";
  if (!uri) {
    return { ok: false, error: "Không đọc được đường dẫn ảnh đã chọn." };
  }

  const normalizedSize =
    typeof input.fileSize === "number" &&
    Number.isFinite(input.fileSize) &&
    input.fileSize >= 0
      ? input.fileSize
      : null;

  if (normalizedSize === 0) {
    return {
      ok: false,
      error: "Tệp ảnh bị trống (0 B). Vui lòng chọn hoặc chụp ảnh khác.",
    };
  }

  const rawMime = normalizeMimeType(input.mimeType);
  if (rawMime && !rawMime.startsWith("image/") && !GENERIC_BINARY_MIMES.has(rawMime)) {
    return {
      ok: false,
      error: "Tệp đã chọn không phải hình ảnh hợp lệ (hỗ trợ JPG, PNG, WEBP).",
    };
  }

  const rawName = extractBaseFileName(input.fileName, uri, "");
  const extFromInput = getFileExtension(rawName || uri);

  if (UNSUPPORTED_IMAGE_EXTENSIONS.has(extFromInput)) {
    return {
      ok: false,
      error: `Định dạng ảnh ${extFromInput.toUpperCase()} không phù hợp để OCR. Hãy chọn ảnh JPG, PNG hoặc WEBP.`,
    };
  }

  if (rawMime === "image/gif" || rawMime === "image/svg+xml") {
    return {
      ok: false,
      error: "Ảnh GIF hoặc SVG không được hỗ trợ cho OCR. Hãy chọn ảnh JPG, PNG hoặc WEBP.",
    };
  }

  const directMimeFromExt = DIRECT_IMAGE_MIME_BY_EXT[extFromInput];
  const directExtFromMime = DIRECT_IMAGE_EXT_BY_MIME[rawMime];

  const isConvertibleByExt = CONVERTIBLE_IMAGE_EXTENSIONS.has(extFromInput);
  const isConvertibleByMime = CONVERTIBLE_IMAGE_MIMES.has(rawMime);

  const isDirectSupported =
    Boolean(directMimeFromExt) ||
    (Boolean(directExtFromMime) && !isConvertibleByExt);

  if (!isDirectSupported) {
    if (isConvertibleByExt || isConvertibleByMime || rawMime.startsWith("image/") || !extFromInput) {
      const inferredName = rawName || "ocr-photo.jpg";
      return {
        ok: true,
        needsPreparation: true,
        reason: "convert_format",
        name: inferredName,
        mimeType: rawMime || "image/heic",
        extension: extFromInput || ".heic",
        fileSize: normalizedSize,
      };
    }

    return {
      ok: false,
      error: "Định dạng ảnh chưa được hỗ trợ. Vui lòng dùng JPG, PNG hoặc WEBP.",
    };
  }

  const finalExt = extFromInput || directExtFromMime || ".jpg";
  const finalMime =
    directMimeFromExt ??
    (rawMime === "image/jpg" || rawMime === "image/pjpeg"
      ? "image/jpeg"
      : rawMime || "image/jpeg");

  const resolvedName =
    rawName && getFileExtension(rawName)
      ? rawName
      : `${rawName || "ocr-photo"}${finalExt}`;

  if (normalizedSize !== null && normalizedSize > OCR_MAX_FILE_BYTES) {
    return {
      ok: true,
      needsPreparation: true,
      reason: "resize_or_compress",
      name: resolvedName,
      mimeType: finalMime,
      extension: finalExt,
      fileSize: normalizedSize,
    };
  }

  return {
    ok: true,
    needsPreparation: false,
    reason: "none",
    name: resolvedName,
    mimeType: finalMime,
    extension: finalExt,
    fileSize: normalizedSize,
  };
}

export type DocumentValidationResult =
  | {
      ok: true;
      file: UploadFileDescriptor;
      extension: ".pdf" | ".docx";
      size: number | null;
    }
  | {
      ok: false;
      error: string;
    };

export function validateDocumentUploadCandidate(input: {
  uri?: string | null;
  name?: string | null;
  mimeType?: string | null;
  size?: number | null;
}): DocumentValidationResult {
  const uri = typeof input.uri === "string" ? input.uri.trim() : "";
  if (!uri) {
    return { ok: false, error: "Không đọc được đường dẫn tệp đã chọn." };
  }

  const rawName = extractBaseFileName(input.name, uri, "");
  const extFromName = getFileExtension(rawName);
  const extFromUri = getFileExtension(uri);
  const resolvedExt = extFromName || extFromUri;
  const rawMime = normalizeMimeType(input.mimeType);

  let finalExtension: ".pdf" | ".docx" | null = null;
  if (resolvedExt === ".pdf") {
    finalExtension = ".pdf";
  } else if (resolvedExt === ".docx") {
    finalExtension = ".docx";
  } else if (!resolvedExt) {
    if (rawMime === PDF_MIME) {
      finalExtension = ".pdf";
    } else if (rawMime === DOCX_MIME) {
      finalExtension = ".docx";
    }
  }

  if (resolvedExt === ".doc") {
    return {
      ok: false,
      error:
        "Định dạng .doc cũ không được hỗ trợ. Vui lòng lưu lại thành .docx hoặc .pdf rồi thử lại.",
    };
  }

  if (!finalExtension) {
    return {
      ok: false,
      error: "Chỉ hỗ trợ tải lên tài liệu .docx hoặc .pdf.",
    };
  }

  if (rawMime && !GENERIC_BINARY_MIMES.has(rawMime)) {
    const matchesPdf = finalExtension === ".pdf" && rawMime === PDF_MIME;
    const matchesDocx =
      finalExtension === ".docx" &&
      (rawMime === DOCX_MIME ||
        rawMime === "application/vnd.ms-word.document.macroenabled.12");

    if (!matchesPdf && !matchesDocx) {
      if (finalExtension === ".pdf" || finalExtension === ".docx") {
        // Android content providers sometimes tag .docx as application/zip; allow if extension matches .docx and zip
        const isZipForDocx =
          finalExtension === ".docx" && rawMime === "application/zip";
        if (!isZipForDocx) {
          return {
            ok: false,
            error: "Loại tệp MIME không khớp với định dạng tài liệu .docx hoặc .pdf.",
          };
        }
      }
    }
  }

  const normalizedSize =
    typeof input.size === "number" &&
    Number.isFinite(input.size) &&
    input.size >= 0
      ? input.size
      : null;

  if (normalizedSize === 0) {
    return {
      ok: false,
      error: "Tệp tài liệu bị trống (0 B). Vui lòng chọn tệp khác.",
    };
  }

  if (normalizedSize !== null && normalizedSize > DOCUMENT_MAX_FILE_BYTES) {
    const sizeText = formatFileSize(normalizedSize) ?? "> 20 MB";
    return {
      ok: false,
      error: `Tệp có dung lượng ${sizeText}, vượt quá giới hạn 20 MB của hệ thống.`,
    };
  }

  const finalName = rawName
    ? getFileExtension(rawName)
      ? rawName
      : `${rawName}${finalExtension}`
    : `document${finalExtension}`;

  return {
    ok: true,
    file: {
      uri,
      name: finalName,
      type: finalExtension === ".pdf" ? PDF_MIME : DOCX_MIME,
    },
    extension: finalExtension,
    size: normalizedSize,
  };
}
