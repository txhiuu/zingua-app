import type {
  SourceLanguageCode,
  TargetLanguageCode,
} from "@/constants/languages";
import type { TranslateTextData } from "@/types/api";

export interface TranslationTimingRecord {
  id: number;
  recordedAt: string;
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
  usedAutoDetect: boolean;
  cacheHit: boolean;
  inputLength: number;
  elapsedMs: number;
}

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 50;
const MAX_TIMING_RECORDS = 20;

interface CacheEntry {
  data: TranslateTextData;
  cachedAt: number;
}

const translationCache = new Map<string, CacheEntry>();
const timingHistory: TranslationTimingRecord[] = [];
let nextTimingId = 1;

export function buildTranslationCacheKey(
  sourceLanguage: SourceLanguageCode,
  targetLanguage: TargetLanguageCode,
  text: string,
): string {
  return `${sourceLanguage}::${targetLanguage}::${text}`;
}

export function getCachedTranslation(
  sourceLanguage: SourceLanguageCode,
  targetLanguage: TargetLanguageCode,
  text: string,
  now = Date.now(),
): TranslateTextData | null {
  const key = buildTranslationCacheKey(sourceLanguage, targetLanguage, text);
  const entry = translationCache.get(key);
  if (!entry) return null;

  if (now - entry.cachedAt > CACHE_TTL_MS) {
    translationCache.delete(key);
    return null;
  }

  // Refresh LRU order on hit.
  translationCache.delete(key);
  translationCache.set(key, entry);
  return entry.data;
}

export function setCachedTranslation(
  sourceLanguage: SourceLanguageCode,
  targetLanguage: TargetLanguageCode,
  text: string,
  data: TranslateTextData,
  now = Date.now(),
): void {
  const key = buildTranslationCacheKey(sourceLanguage, targetLanguage, text);
  if (translationCache.has(key)) {
    translationCache.delete(key);
  }
  translationCache.set(key, { data, cachedAt: now });

  while (translationCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = translationCache.keys().next().value;
    if (oldestKey === undefined) break;
    translationCache.delete(oldestKey);
  }
}

export function clearTranslationCache(): void {
  translationCache.clear();
}

export function getTranslationCacheSize(): number {
  return translationCache.size;
}

/**
 * Records non-sensitive request timing metrics (never stores original or translated text).
 */
export function recordTranslationTiming(
  entry: Omit<TranslationTimingRecord, "id" | "recordedAt">,
): TranslationTimingRecord {
  const record: TranslationTimingRecord = {
    ...entry,
    id: nextTimingId++,
    recordedAt: new Date().toISOString(),
  };

  timingHistory.unshift(record);
  if (timingHistory.length > MAX_TIMING_RECORDS) {
    timingHistory.length = MAX_TIMING_RECORDS;
  }

  return record;
}

export function getRecentTranslationTimings(): readonly TranslationTimingRecord[] {
  return timingHistory;
}
