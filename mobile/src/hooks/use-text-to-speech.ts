import * as Speech from "expo-speech";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  getLanguageName,
  type TargetLanguageCode,
} from "@/constants/languages";
import {
  resolveSpeechParamsForPlatform,
  type SpeechVoiceCandidate,
} from "@/utils/speech-helpers";

export type TtsStatus =
  | "idle"
  | "preparing"
  | "speaking"
  | "completed"
  | "stopped"
  | "failed";

export interface UseTextToSpeechOptions {
  targetLanguage: TargetLanguageCode;
  text: string;
}

export interface UseTextToSpeechReturn {
  status: TtsStatus;
  isPreparing: boolean;
  isSpeaking: boolean;
  locale: string;
  hasMatchingVoice: boolean | null;
  hintMessage: string | null;
  errorMessage: string | null;
  canSpeak: boolean;
  speak: () => Promise<void>;
  stop: () => Promise<void>;
  restart: () => Promise<void>;
}

interface ScopedSpeechState {
  contextKey: string;
  status: TtsStatus;
  message: string | null;
}

export function useTextToSpeech({
  targetLanguage,
  text,
}: UseTextToSpeechOptions): UseTextToSpeechReturn {
  const trimmedText = text.trim();
  const contextKey = `${targetLanguage}:${trimmedText}`;
  const platform = process.env.EXPO_OS;

  const [speechState, setSpeechState] = useState<ScopedSpeechState>({
    contextKey,
    status: "idle",
    message: null,
  });
  const [availableVoices, setAvailableVoices] = useState<
    SpeechVoiceCandidate[] | null
  >(null);
  const [voicesChecked, setVoicesChecked] = useState(false);

  const mountedRef = useRef(true);
  const utteranceIdRef = useRef(0);
  const activeSessionRef = useRef(false);
  const watchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const availableVoicesRef = useRef<SpeechVoiceCandidate[] | null>(null);
  const voicesCheckedRef = useRef(false);

  const clearWatchdog = useCallback(() => {
    if (watchdogRef.current) {
      clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
  }, []);

  const refreshVoices = useCallback(async (): Promise<{
    voices: SpeechVoiceCandidate[] | null;
    checked: boolean;
  }> => {
    try {
      const result = await Speech.getAvailableVoicesAsync();
      const normalized = Array.isArray(result) ? result : [];
      availableVoicesRef.current = normalized;
      voicesCheckedRef.current = true;
      if (mountedRef.current) {
        setAvailableVoices(normalized);
        setVoicesChecked(true);
      }
      return { voices: normalized, checked: true };
    } catch {
      availableVoicesRef.current = null;
      voicesCheckedRef.current = true;
      if (mountedRef.current) {
        setAvailableVoices(null);
        setVoicesChecked(true);
      }
      return { voices: null, checked: true };
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    Speech.getAvailableVoicesAsync()
      .then((result) => {
        const normalized = Array.isArray(result) ? result : [];
        availableVoicesRef.current = normalized;
        voicesCheckedRef.current = true;
        if (!mountedRef.current) return;
        setAvailableVoices(normalized);
        setVoicesChecked(true);
      })
      .catch(() => {
        availableVoicesRef.current = null;
        voicesCheckedRef.current = true;
        if (!mountedRef.current) return;
        setAvailableVoices(null);
        setVoicesChecked(true);
      });

    return () => {
      mountedRef.current = false;
      utteranceIdRef.current += 1;
      activeSessionRef.current = false;
      clearWatchdog();
      Speech.stop().catch(() => {});
    };
  }, [clearWatchdog]);

  const resolution = useMemo(
    () =>
      resolveSpeechParamsForPlatform({
        platform,
        targetLanguage,
        voices: availableVoices,
        voicesChecked,
      }),
    [availableVoices, platform, targetLanguage, voicesChecked],
  );

  const canSpeak = trimmedText.length > 0;
  const activeState: ScopedSpeechState =
    speechState.contextKey === contextKey
      ? speechState
      : { contextKey, status: "idle", message: null };

  const status = activeState.status;
  const isPreparing = status === "preparing";
  const isSpeaking = status === "speaking";
  const errorMessage = status === "failed" ? activeState.message : null;
  const hintMessage =
    status !== "failed"
      ? (activeState.message ??
        (canSpeak && resolution.hasMatchingVoice === false
          ? resolution.missingVoiceHint
          : null))
      : null;

  const stop = useCallback(async () => {
    const wasActive = activeSessionRef.current;
    utteranceIdRef.current += 1;
    activeSessionRef.current = false;
    clearWatchdog();

    try {
      await Speech.stop();
    } catch {
      // Ignore stop error when idle
    }

    if (mountedRef.current) {
      setSpeechState({
        contextKey,
        status: wasActive ? "stopped" : "idle",
        message: null,
      });
    }
  }, [clearWatchdog, contextKey]);

  // Stop active playback when translated output or target language changes.
  useEffect(() => {
    if (!activeSessionRef.current) return;
    const stopEpoch = ++utteranceIdRef.current;
    activeSessionRef.current = false;
    clearWatchdog();

    Speech.stop()
      .catch(() => {})
      .finally(() => {
        if (mountedRef.current && utteranceIdRef.current === stopEpoch) {
          setSpeechState({
            contextKey,
            status: "stopped",
            message: null,
          });
        }
      });
  }, [clearWatchdog, contextKey]);

  // Stop speech when leaving the screen or switching tabs.
  useFocusEffect(
    useCallback(() => {
      return () => {
        if (activeSessionRef.current) {
          void stop();
        } else {
          utteranceIdRef.current += 1;
          clearWatchdog();
          Speech.stop().catch(() => {});
        }
      };
    }, [clearWatchdog, stop]),
  );

  const startUtterance = useCallback(
    (
      myUtteranceId: number,
      myContextKey: string,
      payloadText: string,
      speechLanguage: string,
      initialVoiceIdentifier: string | undefined,
      missingVoiceHint: string | null,
      initialAllowFallback: boolean,
      truncationNote: string | null,
    ) => {
      function attempt(
        voiceIdentifier: string | undefined,
        allowFallbackWithoutVoice: boolean,
      ) {
        let started = false;
        clearWatchdog();

        const watchdogDelayMs = platform === "android" ? 3500 : 2500;
        watchdogRef.current = setTimeout(() => {
          watchdogRef.current = null;
          if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
            return;
          }
          if (started) return;

          Speech.isSpeakingAsync()
            .then((nativeSpeaking) => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              if (nativeSpeaking) {
                started = true;
                setSpeechState({
                  contextKey: myContextKey,
                  status: "speaking",
                  message: truncationNote,
                });
                return;
              }

              activeSessionRef.current = false;
              setSpeechState({
                contextKey: myContextKey,
                status: "failed",
                message:
                  missingVoiceHint ??
                  "Không phát được âm thanh. Kiểm tra cài đặt TTS và âm lượng trên thiết bị.",
              });
            })
            .catch(() => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              activeSessionRef.current = false;
              setSpeechState({
                contextKey: myContextKey,
                status: "failed",
                message:
                  missingVoiceHint ??
                  "Không phát được âm thanh. Kiểm tra cài đặt TTS trên thiết bị.",
              });
            });
        }, watchdogDelayMs);

        try {
          Speech.speak(payloadText, {
            language: speechLanguage,
            ...(voiceIdentifier ? { voice: voiceIdentifier } : {}),
            rate: platform === "android" ? 1.0 : 0.95,
            pitch: 1.0,
            volume: 1.0,
            onStart: () => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              started = true;
              clearWatchdog();
              activeSessionRef.current = true;
              setSpeechState({
                contextKey: myContextKey,
                status: "speaking",
                message: truncationNote,
              });
            },
            onDone: () => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              clearWatchdog();
              activeSessionRef.current = false;
              setSpeechState({
                contextKey: myContextKey,
                status: "completed",
                message: null,
              });
            },
            onStopped: () => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              clearWatchdog();
              activeSessionRef.current = false;
              setSpeechState({
                contextKey: myContextKey,
                status: "stopped",
                message: null,
              });
            },
            onError: () => {
              if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
                return;
              }
              clearWatchdog();

              if (allowFallbackWithoutVoice && voiceIdentifier && !started) {
                attempt(undefined, false);
                return;
              }

              activeSessionRef.current = false;
              const langName = getLanguageName(targetLanguage);
              setSpeechState({
                contextKey: myContextKey,
                status: "failed",
                message:
                  missingVoiceHint ??
                  (platform === "android"
                    ? `Không tìm thấy giọng đọc ${langName} hoặc dịch vụ TTS Android chưa sẵn sàng.`
                    : `Không thể phát giọng đọc ${langName} trên thiết bị.`),
              });
            },
          });
        } catch {
          clearWatchdog();
          activeSessionRef.current = false;
          setSpeechState({
            contextKey: myContextKey,
            status: "failed",
            message: "Trình đọc văn bản trên thiết bị gặp sự cố.",
          });
        }
      }

      attempt(initialVoiceIdentifier, initialAllowFallback);
    },
    [clearWatchdog, platform, targetLanguage],
  );

  const speak = useCallback(async () => {
    if (!trimmedText) return;

    const myUtteranceId = ++utteranceIdRef.current;
    const myContextKey = contextKey;
    clearWatchdog();

    activeSessionRef.current = true;
    setSpeechState({
      contextKey: myContextKey,
      status: "preparing",
      message: null,
    });

    try {
      const currentlySpeaking = await Speech.isSpeakingAsync().catch(
        () => activeSessionRef.current,
      );
      if (currentlySpeaking) {
        await Speech.stop().catch(() => {});
      }
    } catch {
      // Safe to proceed if isSpeakingAsync fails
    }

    if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
      return;
    }

    // Re-check voices if Android TTS hadn't finished binding on mount.
    let currentVoices = availableVoicesRef.current;
    let currentChecked = voicesCheckedRef.current;
    if (!currentChecked || (currentVoices !== null && currentVoices.length === 0)) {
      const refreshed = await refreshVoices();
      currentVoices = refreshed.voices;
      currentChecked = refreshed.checked;
    }

    if (!mountedRef.current || utteranceIdRef.current !== myUtteranceId) {
      return;
    }

    const activeResolution = resolveSpeechParamsForPlatform({
      platform,
      targetLanguage,
      voices: currentVoices,
      voicesChecked: currentChecked,
    });

    const maxLen = Speech.maxSpeechInputLength;
    let payloadText = trimmedText;
    let truncationNote: string | null = null;
    if (typeof maxLen === "number" && maxLen > 0 && trimmedText.length > maxLen) {
      payloadText = trimmedText.slice(0, maxLen);
      truncationNote = `Đọc ${maxLen.toLocaleString()} ký tự đầu theo giới hạn thiết bị.`;
    }

    startUtterance(
      myUtteranceId,
      myContextKey,
      payloadText,
      activeResolution.requestLanguage,
      activeResolution.matchedVoice?.identifier,
      activeResolution.missingVoiceHint,
      platform === "android",
      truncationNote,
    );
  }, [
    clearWatchdog,
    contextKey,
    platform,
    refreshVoices,
    startUtterance,
    targetLanguage,
    trimmedText,
  ]);

  const restart = useCallback(async () => {
    await speak();
  }, [speak]);

  return {
    status,
    isPreparing,
    isSpeaking,
    locale: resolution.targetLocale,
    hasMatchingVoice: resolution.hasMatchingVoice,
    hintMessage,
    errorMessage,
    canSpeak,
    speak,
    stop,
    restart,
  };
}
