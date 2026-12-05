export type BaseUrlValidationResult =
  | { ok: true; url: string }
  | { ok: false; error: string };

export interface ResolvedBaseUrl {
  baseUrl: string | null;
  source: "override" | "env" | "unconfigured";
  configError: string | null;
}

/**
 * Validates and normalizes an HTTP/HTTPS Backend Base URL.
 * Strips trailing slashes and rejects query strings, hashes, or missing hostnames.
 */
export function validateAndNormalizeBaseUrl(
  raw: string,
): BaseUrlValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Vui lòng nhập URL máy chủ Backend (ví dụ: http://192.168.x.x:5001).",
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: `URL không đúng định dạng: "${trimmed}". Hãy kiểm tra lại địa chỉ IP và cổng.`,
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: `Giao thức không hợp lệ (${parsed.protocol}). Chỉ hỗ trợ http:// hoặc https://.`,
    };
  }

  if (!parsed.hostname) {
    return {
      ok: false,
      error: "URL thiếu tên miền hoặc địa chỉ IP máy chủ.",
    };
  }

  if (parsed.search || parsed.hash) {
    return {
      ok: false,
      error: "Base URL không được chứa tham số truy vấn (?) hoặc dấu #.",
    };
  }

  const normalized = trimmed.replace(/\/+$/, "");
  return { ok: true, url: normalized };
}

export function isLocalhostUrl(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return (
      hostname === "localhost" ||
      hostname === "127.0.0.1" ||
      hostname === "::1"
    );
  } catch {
    return false;
  }
}

export function buildApiEndpoint(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  return `${cleanBase}${cleanPath}`;
}
