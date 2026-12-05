import { File } from "expo-file-system";

/**
 * Safely resolves actual byte size of a local file URI when readable by expo-file-system.
 */
export function resolveLocalFileSize(
  uri: string | null | undefined,
  reportedSize?: number | null,
): number | null {
  if (
    typeof reportedSize === "number" &&
    Number.isFinite(reportedSize) &&
    reportedSize >= 0
  ) {
    return reportedSize;
  }

  if (!uri || typeof uri !== "string") {
    return null;
  }

  try {
    const file = new File(uri);
    if (file.exists && typeof file.size === "number" && Number.isFinite(file.size)) {
      return file.size;
    }
  } catch {
    // Some platform URIs may disallow direct metadata lookup until copied
  }

  return null;
}
