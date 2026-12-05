import {
  getLanguageName,
  getLanguageOption,
  type TargetLanguageCode,
} from "@/constants/languages";

export interface SpeechVoiceCandidate {
  identifier: string;
  name?: string;
  language: string;
  quality?: string;
}

export interface PlatformSpeechResolution {
  /**
   * Value passed to Speech.speak(..., { language }).
   * On Android, expo-speech uses Locale.Builder().setLanguage(it), which throws
   * IllformedLocaleException on hyphenated tags like "vi-VN", so Android receives
   * the bare ISO-639 base tag ("vi", "en", ...), while iOS/Web use full BCP-47 ("vi-VN").
   */
  requestLanguage: string;
  targetLocale: string;
  matchedVoice: SpeechVoiceCandidate | null;
  hasMatchingVoice: boolean | null;
  missingVoiceHint: string | null;
}

function normalizeTag(tag: string): string {
  return tag.trim().replace(/_/g, "-").toLowerCase();
}

function getBaseAliases(targetCode: TargetLanguageCode, normalizedLocale: string): string[] {
  const base = normalizedLocale.split("-")[0];
  if (targetCode === "zh" || base === "zh") {
    // Some Android TTS engines report Mandarin Chinese voices under cmn-*
    return ["zh", "cmn"];
  }
  return [base];
}

export function voiceMatchesTarget(
  voiceLanguage: string,
  targetCode: TargetLanguageCode,
  targetLocale: string,
): boolean {
  const normalizedVoice = normalizeTag(voiceLanguage);
  const normalizedTarget = normalizeTag(targetLocale);
  if (normalizedVoice === normalizedTarget) return true;

  const aliases = getBaseAliases(targetCode, normalizedTarget);
  return aliases.some(
    (alias) =>
      normalizedVoice === alias || normalizedVoice.startsWith(`${alias}-`),
  );
}

function scoreAndroidVoice(
  voice: SpeechVoiceCandidate,
  targetCode: TargetLanguageCode,
  targetLocale: string,
): number {
  const normalizedVoice = normalizeTag(voice.language);
  const normalizedTarget = normalizeTag(targetLocale);
  if (!voiceMatchesTarget(voice.language, targetCode, targetLocale)) {
    return -1;
  }

  let score = 10;
  if (normalizedVoice === normalizedTarget) {
    score += 50;
  } else if (normalizedVoice === targetCode) {
    score += 20;
  }

  if (voice.quality === "Enhanced") {
    score += 15;
  }

  // Prefer offline/local voices on Android when available so audio starts without network lag.
  const idLower = voice.identifier.toLowerCase();
  if (idLower.includes("-local") || !idLower.includes("-network")) {
    score += 10;
  }

  return score;
}

export function pickBestAndroidVoice(
  voices: readonly SpeechVoiceCandidate[],
  targetCode: TargetLanguageCode,
  targetLocale: string,
): SpeechVoiceCandidate | null {
  let best: SpeechVoiceCandidate | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const score = scoreAndroidVoice(voice, targetCode, targetLocale);
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  return best;
}

export function resolveSpeechParamsForPlatform(options: {
  platform: string | undefined;
  targetLanguage: TargetLanguageCode;
  voices: readonly SpeechVoiceCandidate[] | null;
  voicesChecked: boolean;
}): PlatformSpeechResolution {
  const { platform, targetLanguage, voices, voicesChecked } = options;
  const targetLocale = getLanguageOption(targetLanguage).speechLocale;
  const requestLanguage =
    platform === "android" ? targetLanguage : targetLocale;

  if (!voicesChecked || voices === null) {
    return {
      requestLanguage,
      targetLocale,
      matchedVoice: null,
      hasMatchingVoice: null,
      missingVoiceHint: null,
    };
  }

  const langName = getLanguageName(targetLanguage);

  if (voices.length === 0) {
    // Empty voice list after check typically means no installed/active TTS data on Android.
    return {
      requestLanguage,
      targetLocale,
      matchedVoice: null,
      hasMatchingVoice: false,
      missingVoiceHint:
        platform === "android"
          ? `Không tìm thấy dữ liệu giọng đọc ${langName} trên thiết bị. Kiểm tra cài đặt Chuyển văn bản thành lời nói của Android.`
          : `Thiết bị chưa sẵn sàng giọng đọc ${langName}.`,
    };
  }

  const matchedVoice =
    platform === "android"
      ? pickBestAndroidVoice(voices, targetLanguage, targetLocale)
      : (voices.find((v) =>
          voiceMatchesTarget(v.language, targetLanguage, targetLocale),
        ) ?? null);

  const hasMatch = matchedVoice !== null;

  return {
    requestLanguage,
    targetLocale,
    matchedVoice: platform === "android" ? matchedVoice : null,
    hasMatchingVoice: hasMatch,
    missingVoiceHint: hasMatch
      ? null
      : platform === "android"
        ? `Không tìm thấy giọng đọc ${langName} trên thiết bị. Kiểm tra cài đặt Chuyển văn bản thành lời nói của Android.`
        : `Thiết bị chưa cài giọng đọc ${langName} (${targetLocale}).`,
  };
}
