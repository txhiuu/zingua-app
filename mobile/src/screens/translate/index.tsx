import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";

import { LanguagePickerModal } from "@/components/language-picker-modal";
import { SpeechControls } from "@/components/speech-controls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import {
  DEFAULT_TEXT_SOURCE_LANGUAGE,
  DEFAULT_TEXT_TARGET_LANGUAGE,
  MAX_TEXT_LENGTH,
  getLanguageName,
  getLanguageOption,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";
import { useTextToSpeech } from "@/hooks/use-text-to-speech";
import { ApiError } from "@/services/api-errors";
import { translateTextWithTiming } from "@/services/translation-api";
import { radius, spacing, useAppTheme } from "@/theme";
import type { TranslateTextData } from "@/types/api";
import {
  getTranslationLanguagePreferences,
  saveTranslationLanguagePreferences,
} from "@/utils/storage";
import { buildTranslationCacheKey } from "@/utils/translation-cache";

const AUTO_TRANSLATE_DEBOUNCE_MS = 850;

type TranslateUiPhase =
  | "idle"
  | "empty"
  | "waiting"
  | "translating"
  | "success"
  | "network_error"
  | "backend_error"
  | "timeout"
  | "cancelled";

export default function TranslateScreen() {
  const router = useRouter();
  const { colors, isDark } = useAppTheme();
  const accentColor = isDark ? colors.primaryTextOnSoft : colors.primary;

  const [sourceLanguage, setSourceLanguage] = useState<SourceLanguageCode>(
    DEFAULT_TEXT_SOURCE_LANGUAGE,
  );
  const [targetLanguage, setTargetLanguage] = useState<TargetLanguageCode>(
    DEFAULT_TEXT_TARGET_LANGUAGE,
  );
  const [pickerMode, setPickerMode] = useState<"source" | "target" | null>(
    null,
  );

  const [text, setText] = useState("");
  const [phase, setPhase] = useState<TranslateUiPhase>("idle");
  const [result, setResult] = useState<TranslateTextData | null>(null);
  const [errorInfo, setErrorInfo] = useState<{
    message: string;
    suggestManualSource: boolean;
  } | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const mountedRef = useRef(true);
  const sourceLangRef = useRef(sourceLanguage);
  const targetLangRef = useRef(targetLanguage);
  const textRef = useRef(text);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeControllerRef = useRef<AbortController | null>(null);
  const inFlightKeyRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    sourceLangRef.current = sourceLanguage;
    targetLangRef.current = targetLanguage;
    textRef.current = text;
  }, [sourceLanguage, targetLanguage, text]);

  const tts = useTextToSpeech({
    targetLanguage,
    text: result?.translatedText ?? "",
  });

  const cancelPendingTranslation = useCallback(() => {
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (activeControllerRef.current) {
      activeControllerRef.current.abort();
      activeControllerRef.current = null;
    }
    inFlightKeyRef.current = null;
    requestIdRef.current += 1;
  }, []);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getTranslationLanguagePreferences().then((prefs) => {
        if (!active || !mountedRef.current) return;
        const changed =
          prefs.sourceLanguage !== sourceLangRef.current ||
          prefs.targetLanguage !== targetLangRef.current;
        if (!changed) return;

        setSourceLanguage(prefs.sourceLanguage);
        setTargetLanguage(prefs.targetLanguage);
        if (textRef.current.trim()) {
          cancelPendingTranslation();
          setResult(null);
          setErrorInfo(null);
        }
      });
      return () => {
        active = false;
      };
    }, [cancelPendingTranslation]),
  );

  useEffect(() => {
    mountedRef.current = true;

    return () => {
      mountedRef.current = false;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      activeControllerRef.current?.abort();
    };
  }, []);

  const runTranslation = useCallback(
    async (
      rawText: string,
      nextSource: SourceLanguageCode,
      nextTarget: TargetLanguageCode,
      options: { bypassCache?: boolean } = {},
    ) => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        cancelPendingTranslation();
        setPhase("empty");
        setResult(null);
        setErrorInfo(null);
        return;
      }

      if (rawText.length > MAX_TEXT_LENGTH) {
        cancelPendingTranslation();
        setPhase("backend_error");
        setErrorInfo({
          message: `Văn bản vượt quá giới hạn ${MAX_TEXT_LENGTH.toLocaleString()} ký tự.`,
          suggestManualSource: false,
        });
        return;
      }

      const requestKey = buildTranslationCacheKey(nextSource, nextTarget, rawText);
      if (inFlightKeyRef.current === requestKey && activeControllerRef.current) {
        // Deduplicate: do not abort and restart an identical request already in flight.
        return;
      }

      cancelPendingTranslation();
      const myRequestId = requestIdRef.current;
      const controller = new AbortController();
      activeControllerRef.current = controller;
      inFlightKeyRef.current = requestKey;

      setPhase("translating");
      setErrorInfo(null);
      setCopiedNotice(false);

      try {
        const timed = await translateTextWithTiming(
          {
            text: rawText,
            sourceLanguage: nextSource,
            targetLanguage: nextTarget,
          },
          {
            signal: controller.signal,
            bypassCache: options.bypassCache,
          },
        );

        if (!mountedRef.current || requestIdRef.current !== myRequestId) {
          return;
        }

        setResult(timed.response.data);
        setPhase("success");
        setErrorInfo(null);
      } catch (error) {
        if (!mountedRef.current || requestIdRef.current !== myRequestId) {
          return;
        }

        if (error instanceof ApiError) {
          if (error.isCancelled) {
            setPhase("cancelled");
            setErrorInfo({
              message: "Đã hủy lượt dịch.",
              suggestManualSource: false,
            });
            return;
          }

          if (error.isTimeout || error.code === "GATEWAY_TIMEOUT") {
            setPhase("timeout");
          } else if (error.isNetworkError) {
            setPhase("network_error");
          } else {
            setPhase("backend_error");
          }

          setErrorInfo({
            message: error.userMessage,
            suggestManualSource:
              nextSource === "auto" &&
              (error.status === 422 || error.code === "UNPROCESSABLE_ENTITY"),
          });
          return;
        }

        setPhase("backend_error");
        setErrorInfo({
          message: "Không thể hoàn tất dịch văn bản. Vui lòng thử lại.",
          suggestManualSource: false,
        });
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null;
          inFlightKeyRef.current = null;
        }
      }
    },
    [cancelPendingTranslation],
  );

  const scheduleAutoTranslation = useCallback(
    (
      nextText: string,
      nextSource: SourceLanguageCode,
      nextTarget: TargetLanguageCode,
    ) => {
      cancelPendingTranslation();
      setResult(null);
      setErrorInfo(null);
      setCopiedNotice(false);

      if (!nextText.trim()) {
        setPhase(nextText.length > 0 ? "empty" : "idle");
        return;
      }

      if (nextText.length > MAX_TEXT_LENGTH) {
        setPhase("backend_error");
        setErrorInfo({
          message: `Văn bản vượt quá giới hạn ${MAX_TEXT_LENGTH.toLocaleString()} ký tự.`,
          suggestManualSource: false,
        });
        return;
      }

      setPhase("waiting");
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        void runTranslation(nextText, nextSource, nextTarget);
      }, AUTO_TRANSLATE_DEBOUNCE_MS);
    },
    [cancelPendingTranslation, runTranslation],
  );

  function updateLanguages(
    nextSource: SourceLanguageCode,
    nextTarget: TargetLanguageCode,
  ) {
    setSourceLanguage(nextSource);
    setTargetLanguage(nextTarget);
    void saveTranslationLanguagePreferences({
      sourceLanguage: nextSource,
      targetLanguage: nextTarget,
    });
    if (text.trim()) {
      scheduleAutoTranslation(text, nextSource, nextTarget);
    }
  }

  function handleSelectSource(nextSource: SourceLanguageCode) {
    if (nextSource !== "auto" && nextSource === targetLanguage) {
      const replacementTarget: TargetLanguageCode =
        sourceLanguage !== "auto"
          ? sourceLanguage
          : nextSource === "vi"
            ? "en"
            : "vi";
      updateLanguages(nextSource, replacementTarget);
      return;
    }
    updateLanguages(nextSource, targetLanguage);
  }

  function handleSelectTarget(nextTarget: TargetLanguageCode) {
    if (sourceLanguage !== "auto" && nextTarget === sourceLanguage) {
      updateLanguages(targetLanguage, nextTarget);
      return;
    }
    updateLanguages(sourceLanguage, nextTarget);
  }

  function handleSwapLanguages() {
    if (sourceLanguage === "auto") return;
    Haptics.selectionAsync().catch(() => {});
    updateLanguages(targetLanguage, sourceLanguage);
  }

  function handleTextChange(nextText: string) {
    setText(nextText);
    scheduleAutoTranslation(nextText, sourceLanguage, targetLanguage);
  }

  function handleClearText() {
    Haptics.selectionAsync().catch(() => {});
    cancelPendingTranslation();
    void tts.stop();
    setText("");
    setResult(null);
    setErrorInfo(null);
    setCopiedNotice(false);
    setPhase("idle");
  }

  function handleTranslateNow() {
    Keyboard.dismiss();
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    const isRetryAfterFailure =
      phase === "network_error" ||
      phase === "backend_error" ||
      phase === "timeout" ||
      phase === "cancelled";
    void runTranslation(text, sourceLanguage, targetLanguage, {
      bypassCache: isRetryAfterFailure,
    });
  }

  function handleCancelTranslation() {
    cancelPendingTranslation();
    setPhase("cancelled");
    setErrorInfo({
      message: "Đã hủy lượt dịch.",
      suggestManualSource: false,
    });
  }

  async function handleCopyTranslation() {
    if (!result?.translatedText) return;
    try {
      await Clipboard.setStringAsync(result.translatedText);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      setCopiedNotice(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) {
          setCopiedNotice(false);
        }
      }, 2000);
    } catch {
      setErrorInfo({
        message: "Không thể sao chép vào bộ nhớ tạm.",
        suggestManualSource: false,
      });
    }
  }

  function handleOpenExplanation() {
    void tts.stop();
    if (result) {
      router.push({
        pathname: "/explanation",
        params: {
          mode: "pair",
          originalText: result.originalText,
          translatedText: result.translatedText,
          sourceLanguage: result.detectedLanguage || result.sourceLanguage,
          targetLanguage: result.targetLanguage,
        },
      });
    } else {
      router.push("/explanation");
    }
  }

  const sourceOption = getLanguageOption(sourceLanguage);
  const targetOption = getLanguageOption(targetLanguage);
  const isSwapDisabled = sourceLanguage === "auto";
  const isTranslating = phase === "translating";
  const isSameDetectedAsTarget =
    phase === "success" &&
    Boolean(result) &&
    sourceLanguage === "auto" &&
    result?.detectedLanguage === targetLanguage;

  const sourceChipLabel =
    sourceLanguage === "auto" && result?.detectedLanguage
      ? `Tự động · ${getLanguageName(result.detectedLanguage)}`
      : sourceLanguage === "auto"
        ? "Tự động"
        : sourceOption.name;

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: spacing.xl,
          gap: spacing.sm,
        }}
      >
        {/* Compact Language Selector Bar */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            padding: 4,
            gap: 4,
          }}
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Chọn ngôn ngữ nguồn: ${sourceOption.name}`}
            onPress={() => setPickerMode("source")}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: radius.md,
              borderCurve: "continuous",
              backgroundColor: pressed ? colors.surfaceElevated : "transparent",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: spacing.sm,
              gap: 4,
            })}
          >
            <ThemedText
              variant="subhead"
              numberOfLines={1}
              style={{ fontWeight: "600", textAlign: "center" }}
            >
              {sourceChipLabel}
            </ThemedText>
            <PlatformIcon
              iosName="chevron.down"
              androidName="keyboard-arrow-down"
              size={16}
              color={colors.textMuted}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hoán đổi ngôn ngữ nguồn và đích"
            accessibilityHint={
              isSwapDisabled
                ? "Chọn ngôn ngữ nguồn cụ thể để hoán đổi"
                : undefined
            }
            disabled={isSwapDisabled}
            onPress={handleSwapLanguages}
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              borderRadius: radius.full,
              backgroundColor: isSwapDisabled
                ? "transparent"
                : pressed
                  ? colors.primarySoft
                  : colors.surfaceElevated,
              alignItems: "center",
              justifyContent: "center",
            })}
          >
            <PlatformIcon
              iosName="arrow.left.arrow.right"
              androidName="swap-horiz"
              size={18}
              color={isSwapDisabled ? colors.disabledText : accentColor}
            />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Chọn ngôn ngữ đích: ${targetOption.name}`}
            onPress={() => setPickerMode("target")}
            style={({ pressed }) => ({
              flex: 1,
              minHeight: 44,
              borderRadius: radius.md,
              borderCurve: "continuous",
              backgroundColor: pressed ? colors.surfaceElevated : "transparent",
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: spacing.sm,
              gap: 4,
            })}
          >
            <ThemedText
              variant="subhead"
              numberOfLines={1}
              style={{ fontWeight: "600", textAlign: "center" }}
            >
              {targetOption.name}
            </ThemedText>
            <PlatformIcon
              iosName="chevron.down"
              androidName="keyboard-arrow-down"
              size={16}
              color={colors.textMuted}
            />
          </Pressable>
        </View>

        {/* Source Input Card */}
        <Card padding="sm" shadow="none" style={{ gap: spacing.xs }}>
          <TextInput
            value={text}
            onChangeText={handleTextChange}
            multiline
            maxLength={MAX_TEXT_LENGTH}
            placeholder="Nhập văn bản cần dịch..."
            placeholderTextColor={colors.textMuted}
            textAlignVertical="top"
            accessibilityLabel="Văn bản cần dịch"
            style={{
              minHeight: 136,
              maxHeight: 220,
              paddingHorizontal: spacing.xxs,
              paddingVertical: spacing.xxs,
              color: colors.textPrimary,
              fontSize: 16,
              lineHeight: 24,
            }}
          />

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              paddingTop: spacing.xxs,
              borderTopWidth: 1,
              borderTopColor: colors.borderSubtle,
            }}
          >
            <ThemedText
              variant="caption"
              tone={text.length >= MAX_TEXT_LENGTH ? "warning" : "muted"}
              tabularNums
            >
              {text.length}/{MAX_TEXT_LENGTH}
            </ThemedText>

            {text.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa văn bản"
                onPress={handleClearText}
                hitSlop={8}
                style={({ pressed }) => ({
                  minHeight: 32,
                  paddingHorizontal: spacing.xs,
                  borderRadius: radius.sm,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  backgroundColor: pressed ? colors.surfaceMuted : "transparent",
                })}
              >
                <PlatformIcon
                  iosName="xmark.circle.fill"
                  androidName="close"
                  size={16}
                  color={colors.textMuted}
                />
                <ThemedText variant="caption" tone="secondary">
                  Xóa
                </ThemedText>
              </Pressable>
            ) : null}
          </View>
        </Card>

        {/* Primary Translate CTA */}
        <View style={{ flexDirection: "row", gap: spacing.xs }}>
          <Button
            title={isTranslating ? "Đang dịch..." : "Dịch"}
            variant="primary"
            size="md"
            loading={isTranslating}
            disabled={!text.trim() || text.length > MAX_TEXT_LENGTH || isTranslating}
            onPress={handleTranslateNow}
            accessibilityLabel="Dịch"
            style={{ flex: 1 }}
          />
          {isTranslating ? (
            <Button
              title="Hủy"
              variant="outline"
              size="md"
              onPress={handleCancelTranslation}
              accessibilityLabel="Hủy lượt dịch"
            />
          ) : null}
        </View>

        {/* Error Strip */}
        {!isTranslating && errorInfo ? (
          <View
            accessibilityRole="alert"
            style={{
              backgroundColor: colors.errorBg,
              borderRadius: radius.lg,
              borderCurve: "continuous",
              padding: spacing.sm,
              gap: spacing.xs,
            }}
          >
            <ThemedText selectable variant="subhead" tone="error">
              {errorInfo.message}
            </ThemedText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
              {text.trim() ? (
                <Button
                  title="Thử lại"
                  variant="outline"
                  size="sm"
                  onPress={handleTranslateNow}
                />
              ) : null}
              {errorInfo.suggestManualSource ? (
                <Button
                  title="Chọn nguồn"
                  variant="secondary"
                  size="sm"
                  onPress={() => setPickerMode("source")}
                />
              ) : null}
            </View>
          </View>
        ) : null}

        {/* Translating Compact Status (when waiting for first/next output) */}
        {isTranslating && !result ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: spacing.xs,
              paddingVertical: spacing.lg,
            }}
          >
            <ActivityIndicator size="small" color={accentColor} />
            <ThemedText variant="subhead" tone="secondary">
              Đang dịch...
            </ThemedText>
          </View>
        ) : null}

        {/* Translation Output Surface */}
        {result?.translatedText ? (
          <Card padding="md" shadow="card" style={{ gap: spacing.sm }}>
            {isSameDetectedAsTarget ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.xs,
                  backgroundColor: colors.warningBg,
                  borderRadius: radius.sm,
                  borderCurve: "continuous",
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.xs,
                }}
              >
                <ThemedText
                  variant="caption"
                  tone="warning"
                  style={{ flex: 1 }}
                >
                  Phát hiện {getLanguageName(result.detectedLanguage)} trùng
                  ngôn ngữ đích.
                </ThemedText>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setPickerMode("source")}
                  hitSlop={6}
                >
                  <ThemedText
                    variant="caption"
                    tone="accent"
                    style={{ fontWeight: "700" }}
                  >
                    Chọn nguồn
                  </ThemedText>
                </Pressable>
              </View>
            ) : null}

            <ThemedText selectable variant="body">
              {result.translatedText}
            </ThemedText>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: spacing.xs,
                paddingTop: spacing.xs,
                borderTopWidth: 1,
                borderTopColor: colors.borderSubtle,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: spacing.xs,
                }}
              >
                <SpeechControls
                  status={tts.status}
                  isPreparing={tts.isPreparing}
                  isSpeaking={tts.isSpeaking}
                  canSpeak={tts.canSpeak}
                  disabled={isTranslating}
                  locale={tts.locale}
                  onSpeak={() => {
                    void tts.speak();
                  }}
                  onStop={() => {
                    void tts.stop();
                  }}
                  onRestart={() => {
                    void tts.restart();
                  }}
                />

                <Button
                  title={copiedNotice ? "Đã chép" : "Sao chép"}
                  variant={copiedNotice ? "secondary" : "outline"}
                  size="sm"
                  disabled={isTranslating}
                  onPress={() => {
                    void handleCopyTranslation();
                  }}
                  leftIcon={
                    <PlatformIcon
                      iosName={copiedNotice ? "checkmark" : "doc.on.doc"}
                      androidName={copiedNotice ? "check" : "content-copy"}
                      size={16}
                      color={
                        copiedNotice
                          ? colors.primaryTextOnSoft
                          : colors.textPrimary
                      }
                    />
                  }
                />
              </View>

              <Button
                title="Giải thích"
                variant="ghost"
                size="sm"
                onPress={handleOpenExplanation}
                leftIcon={
                  <PlatformIcon
                    iosName="sparkles"
                    androidName="auto-awesome"
                    size={16}
                    color={accentColor}
                  />
                }
              />
            </View>

            {tts.isSpeaking ? (
              <ThemedText variant="caption" tone="accent">
                Đang phát âm thanh
              </ThemedText>
            ) : tts.errorMessage ? (
              <ThemedText selectable variant="caption" tone="error">
                {tts.errorMessage}
              </ThemedText>
            ) : tts.hintMessage ? (
              <ThemedText selectable variant="caption" tone="warning">
                {tts.hintMessage}
              </ThemedText>
            ) : null}
          </Card>
        ) : null}

        {/* Minimal Empty Hint */}
        {!isTranslating && !result && !errorInfo ? (
          <View style={{ alignItems: "center", paddingTop: spacing.md }}>
            <ThemedText variant="caption" tone="muted">
              {phase === "waiting"
                ? "Chuẩn bị dịch..."
                : "Bản dịch sẽ hiển thị tại đây."}
            </ThemedText>
          </View>
        ) : null}
      </ScrollView>

      <LanguagePickerModal
        visible={pickerMode !== null}
        mode={pickerMode ?? "source"}
        selectedSource={sourceLanguage}
        selectedTarget={targetLanguage}
        onSelectSource={handleSelectSource}
        onSelectTarget={handleSelectTarget}
        onClose={() => setPickerMode(null)}
      />
    </KeyboardAvoidingView>
  );
}
