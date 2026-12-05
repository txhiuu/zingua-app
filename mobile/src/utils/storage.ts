import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  DEFAULT_TEXT_SOURCE_LANGUAGE,
  DEFAULT_TEXT_TARGET_LANGUAGE,
  TARGET_LANGUAGES,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";
import {
  isLocalhostUrl,
  validateAndNormalizeBaseUrl,
  type ResolvedBaseUrl,
} from "@/utils/url";

export const STORAGE_KEYS = {
  apiBaseUrlOverride: "lingoai:api_base_url_override",
  sourceLanguage: "lingoai:translate:source_language",
  targetLanguage: "lingoai:translate:target_language",
  lastHealthCheck: "lingoai:phase1:last_health_check",
} as const;

export interface StoredHealthCheckSummary {
  checkedAt: string;
  httpStatus: number | null;
  responseTimeMs: number | null;
  baseUrl?: string;
}

export interface TranslationLanguagePreferences {
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
}

const VALID_TARGET_CODES = new Set<string>(
  TARGET_LANGUAGES.map((item) => item.code),
);

export function isTargetLanguageCode(
  value: unknown,
): value is TargetLanguageCode {
  return typeof value === "string" && VALID_TARGET_CODES.has(value);
}

export function isSourceLanguageCode(
  value: unknown,
): value is SourceLanguageCode {
  return value === "auto" || isTargetLanguageCode(value);
}

export function getEnvApiBaseUrl(): {
  baseUrl: string | null;
  configError: string | null;
} {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim() ?? "";
  if (!raw) {
    return {
      baseUrl: null,
      configError:
        "Chưa cấu hình EXPO_PUBLIC_API_URL trong mobile/.env và chưa có URL lưu trong Cài đặt.",
    };
  }

  const validated = validateAndNormalizeBaseUrl(raw);
  if (!validated.ok) {
    return {
      baseUrl: null,
      configError: `EXPO_PUBLIC_API_URL không hợp lệ: ${validated.error}`,
    };
  }

  return { baseUrl: validated.url, configError: null };
}

export async function getApiBaseUrlOverride(): Promise<string | null> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.apiBaseUrlOverride);
    if (!raw) return null;
    const validated = validateAndNormalizeBaseUrl(raw);
    return validated.ok ? validated.url : null;
  } catch {
    return null;
  }
}

export async function saveApiBaseUrlOverride(rawUrl: string): Promise<string> {
  const validated = validateAndNormalizeBaseUrl(rawUrl);
  if (!validated.ok) {
    throw new Error(validated.error);
  }
  await AsyncStorage.setItem(STORAGE_KEYS.apiBaseUrlOverride, validated.url);
  return validated.url;
}

export async function clearApiBaseUrlOverride(): Promise<void> {
  await AsyncStorage.removeItem(STORAGE_KEYS.apiBaseUrlOverride);
}

export async function resolveEffectiveApiBaseUrl(): Promise<ResolvedBaseUrl> {
  const override = await getApiBaseUrlOverride();
  if (override) {
    return {
      baseUrl: override,
      source: "override",
      configError: null,
    };
  }

  const env = getEnvApiBaseUrl();
  if (env.baseUrl) {
    return {
      baseUrl: env.baseUrl,
      source: "env",
      configError: null,
    };
  }

  return {
    baseUrl: null,
    source: "unconfigured",
    configError: env.configError,
  };
}

export async function getTranslationLanguagePreferences(): Promise<TranslationLanguagePreferences> {
  try {
    const [rawSource, rawTarget] = await Promise.all([
      AsyncStorage.getItem(STORAGE_KEYS.sourceLanguage),
      AsyncStorage.getItem(STORAGE_KEYS.targetLanguage),
    ]);

    const sourceLanguage = isSourceLanguageCode(rawSource)
      ? rawSource
      : DEFAULT_TEXT_SOURCE_LANGUAGE;
    let targetLanguage = isTargetLanguageCode(rawTarget)
      ? rawTarget
      : DEFAULT_TEXT_TARGET_LANGUAGE;

    if (sourceLanguage !== "auto" && sourceLanguage === targetLanguage) {
      targetLanguage =
        TARGET_LANGUAGES.find((item) => item.code !== sourceLanguage)?.code ??
        DEFAULT_TEXT_TARGET_LANGUAGE;
    }

    return { sourceLanguage, targetLanguage };
  } catch {
    return {
      sourceLanguage: DEFAULT_TEXT_SOURCE_LANGUAGE,
      targetLanguage: DEFAULT_TEXT_TARGET_LANGUAGE,
    };
  }
}

export async function saveTranslationLanguagePreferences(
  prefs: TranslationLanguagePreferences,
): Promise<void> {
  try {
    await Promise.all([
      AsyncStorage.setItem(STORAGE_KEYS.sourceLanguage, prefs.sourceLanguage),
      AsyncStorage.setItem(STORAGE_KEYS.targetLanguage, prefs.targetLanguage),
    ]);
  } catch {
    // Non-fatal persistence failure should never block translation UX
  }
}

export async function getLastHealthCheck(): Promise<{
  available: boolean;
  summary: StoredHealthCheckSummary | null;
}> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEYS.lastHealthCheck);
    if (!raw) {
      return { available: true, summary: null };
    }
    const parsed = JSON.parse(raw) as StoredHealthCheckSummary;
    if (parsed && typeof parsed.checkedAt === "string") {
      return { available: true, summary: parsed };
    }
    return { available: true, summary: null };
  } catch {
    return { available: false, summary: null };
  }
}

export async function saveLastHealthCheck(
  summary: StoredHealthCheckSummary,
): Promise<boolean> {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEYS.lastHealthCheck,
      JSON.stringify(summary),
    );
    return true;
  } catch {
    return false;
  }
}

export { isLocalhostUrl, validateAndNormalizeBaseUrl };
