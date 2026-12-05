export type TargetLanguageCode =
  | "vi"
  | "en"
  | "ja"
  | "ko"
  | "zh"
  | "fr"
  | "de"
  | "es";

export type SourceLanguageCode = "auto" | TargetLanguageCode;

export interface LanguageOption<TCode extends string = TargetLanguageCode> {
  code: TCode;
  name: string;
  nativeName: string;
  speechLocale: string;
}

export const MAX_TEXT_LENGTH = 5000;

export const DEFAULT_SOURCE_LANGUAGE: SourceLanguageCode = "auto";
export const DEFAULT_TARGET_LANGUAGE: TargetLanguageCode = "en";
export const DEFAULT_TEXT_SOURCE_LANGUAGE: SourceLanguageCode = "en";
export const DEFAULT_TEXT_TARGET_LANGUAGE: TargetLanguageCode = "vi";

export const AUTO_DETECT_LANGUAGE: LanguageOption<"auto"> = {
  code: "auto",
  name: "Tự động phát hiện",
  nativeName: "Auto",
  speechLocale: "vi-VN",
};

/**
 * Matches web/src/constants/languages.js and Backend supportedLanguages exactly.
 */
export const TARGET_LANGUAGES: readonly LanguageOption<TargetLanguageCode>[] = [
  { code: "vi", name: "Tiếng Việt", nativeName: "Tiếng Việt", speechLocale: "vi-VN" },
  { code: "en", name: "Tiếng Anh", nativeName: "English", speechLocale: "en-US" },
  { code: "ja", name: "Tiếng Nhật", nativeName: "日本語", speechLocale: "ja-JP" },
  { code: "ko", name: "Tiếng Hàn", nativeName: "한국어", speechLocale: "ko-KR" },
  { code: "zh", name: "Tiếng Trung", nativeName: "中文", speechLocale: "zh-CN" },
  { code: "fr", name: "Tiếng Pháp", nativeName: "Français", speechLocale: "fr-FR" },
  { code: "de", name: "Tiếng Đức", nativeName: "Deutsch", speechLocale: "de-DE" },
  { code: "es", name: "Tiếng Tây Ban Nha", nativeName: "Español", speechLocale: "es-ES" },
] as const;

export const SOURCE_LANGUAGES: readonly LanguageOption<SourceLanguageCode>[] = [
  AUTO_DETECT_LANGUAGE,
  ...TARGET_LANGUAGES,
] as const;

export function getLanguageOption(
  code: SourceLanguageCode,
): LanguageOption<SourceLanguageCode> {
  if (code === "auto") return AUTO_DETECT_LANGUAGE;
  return (
    TARGET_LANGUAGES.find((item) => item.code === code) ?? TARGET_LANGUAGES[0]
  );
}

export function getLanguageName(code: string | undefined): string {
  if (!code) return "Không xác định";
  if (code === "auto") return AUTO_DETECT_LANGUAGE.name;
  return (
    TARGET_LANGUAGES.find((item) => item.code === code)?.name ?? code
  );
}
