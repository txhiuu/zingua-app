import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const BACKEND_ROOT = path.resolve(__dirname, "../..");
export const UPLOADS_DIR = path.join(BACKEND_ROOT, "uploads");
export const TESSDATA_DIR = path.join(BACKEND_ROOT, "tessdata");

/**
 * Resolves a stored filePath ("uploads/x.pdf" or legacy "src/uploads/x.pdf")
 * safely into BACKEND_ROOT/uploads without directory traversal.
 */
export function resolveStoredUploadPath(storedFilePath) {
  if (!storedFilePath || typeof storedFilePath !== "string") return null;
  const fileName = path.basename(storedFilePath.replace(/\\/g, "/"));
  if (!fileName || fileName === "." || fileName === "..") return null;
  return path.join(UPLOADS_DIR, fileName);
}
