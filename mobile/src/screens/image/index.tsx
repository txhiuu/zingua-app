import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Pressable,
  ScrollView,
  TextInput,
  View,
} from "react-native";

import { CompactLanguageBar } from "@/components/compact-language-bar";
import { LanguagePickerModal } from "@/components/language-picker-modal";
import { SpeechControls } from "@/components/speech-controls";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import {
  DEFAULT_SOURCE_LANGUAGE,
  DEFAULT_TEXT_TARGET_LANGUAGE,
  MAX_TEXT_LENGTH,
  getLanguageName,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";
import { useLanguagePair } from "@/hooks/use-language-pair";
import { useTextToSpeech } from "@/hooks/use-text-to-speech";
import { ApiError } from "@/services/api-errors";
import { submitImageOcr } from "@/services/ocr-api";
import {
  streamTextTranslation,
  translateTextWithTiming,
} from "@/services/translation-api";
import { radius, spacing, useAppTheme } from "@/theme";
import type { TranslateTextData } from "@/types/api";
import {
  prepareImageForOcr,
  type PreparedOcrImage,
} from "@/utils/image-prepare";
import { formatFileSize } from "@/utils/media-validation";

type OcrPhase =
  | "idle"
  | "preparing"
  | "uploading"
  | "recognizing"
  | "success"
  | "failed"
  | "cancelled";

type TranslationPhase =
  | "idle"
  | "translating"
  | "success"
  | "failed"
  | "cancelled";

export default function ImageScreen() {
  const router = useRouter();
  const { colors, isDark } = useAppTheme();
  const accentColor = isDark ? colors.primaryTextOnSoft : colors.primary;

  const {
    sourceLanguage,
    targetLanguage,
    pickerMode,
    setPickerMode,
    selectSource,
    selectTarget,
    swapLanguages,
  } = useLanguagePair({
    initialSource: DEFAULT_SOURCE_LANGUAGE,
    initialTarget: DEFAULT_TEXT_TARGET_LANGUAGE,
  });

  const [selectedImage, setSelectedImage] = useState<PreparedOcrImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [permissionPrompt, setPermissionPrompt] = useState<{
    message: string;
    canOpenSettings: boolean;
  } | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  const [ocrPhase, setOcrPhase] = useState<OcrPhase>("idle");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrText, setOcrText] = useState("");
  const [copiedOcrNotice, setCopiedOcrNotice] = useState(false);

  const [translatePhase, setTranslatePhase] =
    useState<TranslationPhase>("idle");
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [translationResult, setTranslationResult] =
    useState<TranslateTextData | null>(null);
  const [partialTranslationText, setPartialTranslationText] = useState("");
  const [translateProgress, setTranslateProgress] = useState<{
    completedChunks: number;
    totalChunks: number;
  } | null>(null);
  const [lastTranslatedSourceText, setLastTranslatedSourceText] = useState("");
  const [copiedTransNotice, setCopiedTransNotice] = useState(false);

  const mountedRef = useRef(true);
  const hasUserPickedRef = useRef(false);
  const pickingRef = useRef(false);
  const inFlightOcrRef = useRef(false);
  const inFlightTranslateKeyRef = useRef<string | null>(null);
  const ocrAbortRef = useRef<AbortController | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const ocrSeqRef = useRef(0);
  const translateSeqRef = useRef(0);
  const ocrCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const transCopyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tts = useTextToSpeech({
    targetLanguage,
    text: translationResult?.translatedText ?? "",
  });
  const stopTtsRef = useRef(tts.stop);
  useEffect(() => {
    stopTtsRef.current = tts.stop;
  }, [tts.stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inFlightOcrRef.current = false;
      inFlightTranslateKeyRef.current = null;
      ocrAbortRef.current?.abort();
      translateAbortRef.current?.abort();
      if (ocrCopyTimerRef.current) clearTimeout(ocrCopyTimerRef.current);
      if (transCopyTimerRef.current) clearTimeout(transCopyTimerRef.current);
      void stopTtsRef.current();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (ocrAbortRef.current) {
          ocrSeqRef.current += 1;
          ocrAbortRef.current.abort();
          ocrAbortRef.current = null;
          inFlightOcrRef.current = false;
          if (mountedRef.current) {
            setOcrPhase("cancelled");
            setUploadPercent(null);
            setOcrError("Đã hủy nhận diện văn bản do chuyển màn hình.");
          }
        }
        if (translateAbortRef.current) {
          translateSeqRef.current += 1;
          translateAbortRef.current.abort();
          translateAbortRef.current = null;
          inFlightTranslateKeyRef.current = null;
          if (mountedRef.current) {
            setTranslatePhase("cancelled");
            setTranslationError("Đã hủy dịch văn bản OCR do chuyển màn hình.");
          }
        }
      };
    }, []),
  );

  async function applyPickedAsset(asset: ImagePicker.ImagePickerAsset) {
    hasUserPickedRef.current = true;
    ocrSeqRef.current += 1;
    translateSeqRef.current += 1;
    inFlightOcrRef.current = false;
    inFlightTranslateKeyRef.current = null;
    ocrAbortRef.current?.abort();
    ocrAbortRef.current = null;
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    void stopTtsRef.current();

    setPermissionPrompt(null);
    setImageError(null);
    setOcrError(null);
    setTranslationError(null);
    setTranslationResult(null);
    setPartialTranslationText("");
    setTranslateProgress(null);
    setLastTranslatedSourceText("");
    setOcrText("");
    setCopiedOcrNotice(false);
    setCopiedTransNotice(false);
    setTranslatePhase("idle");
    setUploadPercent(null);
    setOcrPhase("preparing");

    const prepared = await prepareImageForOcr({
      uri: asset.uri,
      fileName: asset.fileName,
      mimeType: asset.mimeType,
      fileSize: asset.fileSize,
      width: asset.width,
      height: asset.height,
    });

    if (!mountedRef.current) return;

    if (!prepared.ok) {
      setOcrPhase("idle");
      setImageError(prepared.error);
      return;
    }

    setSelectedImage(prepared);
    setOcrPhase("idle");
    Haptics.selectionAsync().catch(() => {});
  }

  // Recover Android Activity-killed camera result safely on mount
  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    let active = true;

    void ImagePicker.getPendingResultAsync()
      .then((pending) => {
        if (!active || !mountedRef.current || hasUserPickedRef.current) {
          return;
        }
        const firstValid = Array.isArray(pending)
          ? pending.find((item) => !("code" in item) && !item.canceled && item.assets?.[0])
          : null;
        if (firstValid && !("code" in firstValid) && !firstValid.canceled && firstValid.assets?.[0]) {
          void applyPickedAsset(firstValid.assets[0]);
        }
      })
      .catch(() => {
        // Ignore non-recoverable pending result errors
      });

    return () => {
      active = false;
    };
  }, []);

  async function runTranslation(
    inputText: string,
    srcLang: SourceLanguageCode,
    tgtLang: TargetLanguageCode,
  ) {
    const trimmed = inputText.trim();
    if (!trimmed) {
      setTranslationError("Nhập hoặc nhận diện văn bản trước khi dịch.");
      return;
    }

    if (srcLang !== "auto" && srcLang === tgtLang) {
      setTranslationError("Ngôn ngữ nguồn và đích phải khác nhau.");
      return;
    }

    if (trimmed.length > MAX_TEXT_LENGTH) {
      setTranslationError(
        `Văn bản OCR dài ${trimmed.length} ký tự, vượt quá giới hạn ${MAX_TEXT_LENGTH} ký tự mỗi lần dịch.`,
      );
      return;
    }

    if (!/[\p{L}\p{N}]/u.test(trimmed)) {
      setTranslatePhase("failed");
      setTranslationError(
        "Nội dung nhận diện chỉ chứa ký tự đặc biệt hoặc không thể dịch.",
      );
      return;
    }

    const requestKey = `${srcLang}::${tgtLang}::${trimmed}`;
    if (inFlightTranslateKeyRef.current === requestKey) {
      return;
    }

    const seq = ++translateSeqRef.current;
    translateAbortRef.current?.abort();
    const controller = new AbortController();
    translateAbortRef.current = controller;
    inFlightTranslateKeyRef.current = requestKey;

    void stopTtsRef.current();
    setTranslatePhase("translating");
    setTranslationError(null);
    setTranslationResult(null);
    setPartialTranslationText("");
    setTranslateProgress(null);
    setCopiedTransNotice(false);

    try {
      let data: TranslateTextData;
      if (trimmed.length > 550) {
        data = await streamTextTranslation(
          {
            text: trimmed,
            sourceLanguage: srcLang,
            targetLanguage: tgtLang,
          },
          {
            onEvent: (ev) => {
              if (!mountedRef.current || seq !== translateSeqRef.current) return;
              if (ev.type === "meta") {
                setTranslateProgress({
                  completedChunks: 0,
                  totalChunks: ev.totalChunks,
                });
                return;
              }
              if (ev.type === "chunk") {
                setPartialTranslationText(
                  (prev) => `${prev}${ev.translatedSegment}${ev.separatorAfter}`,
                );
                setTranslateProgress({
                  completedChunks: ev.chunkIndex + 1,
                  totalChunks: ev.totalChunks,
                });
              }
            },
          },
          { signal: controller.signal },
        );
      } else {
        const timed = await translateTextWithTiming(
          {
            text: trimmed,
            sourceLanguage: srcLang,
            targetLanguage: tgtLang,
          },
          { signal: controller.signal },
        );
        data = timed.response.data;
      }

      if (!mountedRef.current || seq !== translateSeqRef.current) {
        return;
      }

      setTranslationResult(data);
      setPartialTranslationText("");
      setTranslateProgress(null);
      setLastTranslatedSourceText(trimmed);
      setTranslatePhase("success");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } catch (error) {
      if (!mountedRef.current || seq !== translateSeqRef.current) {
        return;
      }

      if (error instanceof ApiError) {
        if (error.isCancelled) {
          setTranslatePhase("cancelled");
          setTranslationError("Đã hủy dịch văn bản OCR.");
          return;
        }
        setTranslatePhase("failed");
        setTranslationError(error.userMessage);
        return;
      }

      setTranslatePhase("failed");
      setTranslationError("Không thể dịch văn bản lúc này. Vui lòng thử lại.");
    } finally {
      if (inFlightTranslateKeyRef.current === requestKey) {
        inFlightTranslateKeyRef.current = null;
      }
      if (translateAbortRef.current === controller) {
        translateAbortRef.current = null;
      }
    }
  }

  async function handlePickFromLibrary() {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setIsPicking(true);
    setPermissionPrompt(null);
    setImageError(null);

    try {
      const pickerResult = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.9,
        allowsEditing: false,
        exif: false,
      });

      if (!mountedRef.current || pickerResult.canceled || !pickerResult.assets?.[0]) {
        return;
      }

      await applyPickedAsset(pickerResult.assets[0]);
    } catch (error) {
      if (!mountedRef.current) return;
      const message =
        error instanceof Error && /permission/i.test(error.message)
          ? "Ứng dụng chưa có quyền truy cập thư viện ảnh. Hãy cấp quyền trong Cài đặt."
          : "Không thể mở thư viện ảnh trên thiết bị.";
      setPermissionPrompt({
        message,
        canOpenSettings: /permission/i.test(message),
      });
    } finally {
      pickingRef.current = false;
      if (mountedRef.current) {
        setIsPicking(false);
      }
    }
  }

  async function handleCaptureFromCamera() {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setIsPicking(true);
    setPermissionPrompt(null);
    setImageError(null);

    try {
      let permission = await ImagePicker.getCameraPermissionsAsync();
      if (!permission.granted) {
        permission = await ImagePicker.requestCameraPermissionsAsync();
      }

      if (!mountedRef.current) return;

      if (!permission.granted) {
        setPermissionPrompt({
          message: permission.canAskAgain
            ? "Zingua cần quyền Camera để chụp văn bản cần dịch. Bạn vẫn có thể chọn ảnh từ Thư viện."
            : "Quyền Camera đang bị tắt. Hãy bật lại trong Cài đặt thiết bị để chụp ảnh trực tiếp.",
          canOpenSettings: !permission.canAskAgain,
        });
        return;
      }

      const cameraResult = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        quality: 0.9,
        allowsEditing: false,
        exif: false,
      });

      if (!mountedRef.current || cameraResult.canceled || !cameraResult.assets?.[0]) {
        return;
      }

      await applyPickedAsset(cameraResult.assets[0]);
    } catch (error) {
      if (!mountedRef.current) return;
      const isUnavailable =
        error instanceof Error && /camera.*not available|simulator/i.test(error.message);
      setImageError(
        isUnavailable
          ? "Thiết bị hiện tại không có camera khả dụng. Hãy chọn ảnh từ Thư viện."
          : "Không thể mở máy ảnh lúc này. Hãy thử lại hoặc chọn ảnh từ Thư viện.",
      );
    } finally {
      pickingRef.current = false;
      if (mountedRef.current) {
        setIsPicking(false);
      }
    }
  }

  function handleClearImage() {
    Haptics.selectionAsync().catch(() => {});
    ocrSeqRef.current += 1;
    translateSeqRef.current += 1;
    inFlightOcrRef.current = false;
    inFlightTranslateKeyRef.current = null;
    ocrAbortRef.current?.abort();
    ocrAbortRef.current = null;
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    void stopTtsRef.current();

    setSelectedImage(null);
    setImageError(null);
    setPermissionPrompt(null);
    setOcrPhase("idle");
    setUploadPercent(null);
    setOcrError(null);
    setOcrText("");
    setTranslationResult(null);
    setPartialTranslationText("");
    setTranslateProgress(null);
    setLastTranslatedSourceText("");
    setTranslationError(null);
    setTranslatePhase("idle");
  }

  async function handleRunOcr() {
    if (
      !selectedImage ||
      inFlightOcrRef.current ||
      ocrPhase === "preparing" ||
      ocrPhase === "uploading" ||
      ocrPhase === "recognizing"
    ) {
      return;
    }

    inFlightOcrRef.current = true;
    const seq = ++ocrSeqRef.current;
    ocrAbortRef.current?.abort();
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    inFlightTranslateKeyRef.current = null;
    void stopTtsRef.current();

    const controller = new AbortController();
    ocrAbortRef.current = controller;

    setOcrPhase("uploading");
    setUploadPercent(0);
    setOcrError(null);
    setTranslationError(null);
    setTranslationResult(null);
    setPartialTranslationText("");
    setTranslateProgress(null);
    setLastTranslatedSourceText("");
    setTranslatePhase("idle");
    setCopiedOcrNotice(false);
    setCopiedTransNotice(false);

    try {
      const response = await submitImageOcr(selectedImage.file, {
        signal: controller.signal,
        onUploadProgress: (progress) => {
          if (!mountedRef.current || seq !== ocrSeqRef.current) return;
          if (progress.percent !== null && progress.percent >= 100) {
            setUploadPercent(100);
            setOcrPhase("recognizing");
          } else {
            setUploadPercent(progress.percent);
          }
        },
      });

      if (!mountedRef.current || seq !== ocrSeqRef.current) {
        return;
      }

      const extracted = response.data.extractedText.trim();
      if (!extracted || !/[\p{L}\p{N}]/u.test(extracted)) {
        setOcrPhase("failed");
        setOcrError("Không tìm thấy văn bản trong ảnh. Vui lòng chọn ảnh khác có chứa nội dung.");
        return;
      }

      setOcrText(extracted);
      setOcrPhase("success");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );

      void runTranslation(extracted, sourceLanguage, targetLanguage);
    } catch (error) {
      if (!mountedRef.current || seq !== ocrSeqRef.current) {
        return;
      }

      if (error instanceof ApiError) {
        if (error.isCancelled) {
          setOcrPhase("cancelled");
          setOcrError("Đã hủy nhận diện văn bản.");
          return;
        }
        setOcrPhase("failed");
        setOcrError(error.userMessage);
        return;
      }

      setOcrPhase("failed");
      setOcrError("Không thể nhận diện văn bản từ ảnh. Vui lòng thử lại.");
    } finally {
      if (ocrAbortRef.current === controller) {
        ocrAbortRef.current = null;
        inFlightOcrRef.current = false;
      }
    }
  }

  function handleCancelOcr() {
    ocrSeqRef.current += 1;
    inFlightOcrRef.current = false;
    ocrAbortRef.current?.abort();
    ocrAbortRef.current = null;
    setOcrPhase("cancelled");
    setUploadPercent(null);
    setOcrError("Đã hủy nhận diện văn bản.");
  }

  function handleCancelTranslation() {
    translateSeqRef.current += 1;
    inFlightTranslateKeyRef.current = null;
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    setTranslatePhase("cancelled");
    setTranslationError("Đã hủy dịch văn bản OCR.");
  }

  function handleApplyLanguagePair(
    nextSource: SourceLanguageCode,
    nextTarget: TargetLanguageCode,
  ) {
    if (ocrText.trim() && ocrPhase !== "uploading" && ocrPhase !== "recognizing") {
      void runTranslation(ocrText, nextSource, nextTarget);
    }
  }

  function handleSelectSourceLang(next: SourceLanguageCode) {
    const updated = selectSource(next);
    handleApplyLanguagePair(updated.sourceLanguage, updated.targetLanguage);
  }

  function handleSelectTargetLang(next: TargetLanguageCode) {
    const updated = selectTarget(next);
    handleApplyLanguagePair(updated.sourceLanguage, updated.targetLanguage);
  }

  function handleSwapLangs() {
    const updated = swapLanguages();
    if (updated) {
      handleApplyLanguagePair(updated.sourceLanguage, updated.targetLanguage);
    }
  }

  async function handleCopyOcrText() {
    if (!ocrText.trim()) return;
    try {
      await Clipboard.setStringAsync(ocrText);
      Haptics.selectionAsync().catch(() => {});
      setCopiedOcrNotice(true);
      if (ocrCopyTimerRef.current) clearTimeout(ocrCopyTimerRef.current);
      ocrCopyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedOcrNotice(false);
      }, 2000);
    } catch {
      setOcrError("Không thể sao chép văn bản nhận diện.");
    }
  }

  async function handleCopyTranslation() {
    if (!translationResult?.translatedText) return;
    try {
      await Clipboard.setStringAsync(translationResult.translatedText);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      setCopiedTransNotice(true);
      if (transCopyTimerRef.current) clearTimeout(transCopyTimerRef.current);
      transCopyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedTransNotice(false);
      }, 2000);
    } catch {
      setTranslationError("Không thể sao chép bản dịch vào bộ nhớ tạm.");
    }
  }

  function handleOpenExplanation() {
    if (!translationResult) return;
    void stopTtsRef.current();
    router.push({
      pathname: "/explanation",
      params: {
        mode: "pair",
        originalText: translationResult.originalText,
        translatedText: translationResult.translatedText,
        sourceLanguage:
          translationResult.detectedLanguage || translationResult.sourceLanguage,
        targetLanguage: translationResult.targetLanguage,
      },
    });
  }

  const isOcrBusy =
    ocrPhase === "preparing" ||
    ocrPhase === "uploading" ||
    ocrPhase === "recognizing";
  const isTranslating = translatePhase === "translating";
  const isBusy = isOcrBusy || isTranslating;

  const trimmedOcr = ocrText.trim();
  const hasUnappliedOcrEdits =
    trimmedOcr.length > 0 &&
    (!translationResult || trimmedOcr !== lastTranslatedSourceText);

  const imageMetaParts: string[] = [];
  if (selectedImage) {
    if (selectedImage.width && selectedImage.height) {
      imageMetaParts.push(`${selectedImage.width}×${selectedImage.height}`);
    }
    const formattedSize = formatFileSize(selectedImage.size);
    if (formattedSize) {
      imageMetaParts.push(formattedSize);
    }
    if (selectedImage.wasOptimized) {
      imageMetaParts.push("Đã chuẩn hóa JPEG");
    }
  }

  const detectedCode =
    sourceLanguage === "auto" && translationResult?.detectedLanguage
      ? translationResult.detectedLanguage
      : null;

  const isSameDetectedAsTarget =
    translatePhase === "success" &&
    Boolean(translationResult) &&
    sourceLanguage === "auto" &&
    translationResult?.detectedLanguage === targetLanguage;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1, backgroundColor: colors.background }}
        contentContainerStyle={{
          padding: spacing.md,
          gap: spacing.md,
          paddingBottom: spacing.xl,
        }}
      >
        <CompactLanguageBar
          sourceLanguage={sourceLanguage}
          targetLanguage={targetLanguage}
          detectedSourceCode={detectedCode}
          disabled={isOcrBusy}
          onPressSource={() => setPickerMode("source")}
          onPressTarget={() => setPickerMode("target")}
          onSwap={handleSwapLangs}
        />

        {permissionPrompt ? (
          <Card
            shadow="none"
            style={{
              backgroundColor: colors.warningBg,
              borderColor: colors.warningBg,
              padding: spacing.sm,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.xs }}>
              <PlatformIcon
                iosName="exclamationmark.triangle"
                androidName="warning-amber"
                size={18}
                color={colors.warning}
              />
              <ThemedText variant="caption" tone="warning" style={{ flex: 1 }}>
                {permissionPrompt.message}
              </ThemedText>
            </View>
            {permissionPrompt.canOpenSettings ? (
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  title="Mở Cài đặt"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    void Linking.openSettings();
                  }}
                />
              </View>
            ) : null}
          </Card>
        ) : null}

        {imageError ? (
          <Card
            shadow="none"
            style={{
              backgroundColor: colors.errorBg,
              borderColor: colors.errorBg,
              padding: spacing.sm,
            }}
          >
            <ThemedText variant="caption" tone="error">
              {imageError}
            </ThemedText>
          </Card>
        ) : null}

        {!selectedImage ? (
          <Card shadow="none" style={{ alignItems: "center", paddingVertical: spacing.xl }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: radius.lg,
                borderCurve: "continuous",
                backgroundColor: colors.primarySoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {ocrPhase === "preparing" ? (
                <ActivityIndicator size="small" color={accentColor} />
              ) : (
                <PlatformIcon
                  iosName="camera.viewfinder"
                  androidName="photo-camera"
                  size={26}
                  color={accentColor}
                />
              )}
            </View>

            <View style={{ alignItems: "center", gap: spacing.xxs }}>
              <ThemedText variant="title">Quét & dịch từ ảnh</ThemedText>
              <ThemedText
                variant="caption"
                tone="secondary"
                style={{ textAlign: "center" }}
              >
                {ocrPhase === "preparing"
                  ? "Đang chuẩn bị ảnh OCR..."
                  : "Chụp ảnh hoặc chọn từ thư viện · Hỗ trợ JPG, PNG, WEBP (tối đa 5 MB)"}
              </ThemedText>
            </View>

            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                justifyContent: "center",
                gap: spacing.xs,
                marginTop: spacing.xs,
              }}
            >
              <Button
                title="Thư viện"
                variant="primary"
                size="sm"
                disabled={isPicking || ocrPhase === "preparing"}
                onPress={() => {
                  void handlePickFromLibrary();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="photo"
                    androidName="photo-library"
                    size={16}
                    color={colors.onPrimary}
                  />
                }
              />
              <Button
                title="Chụp ảnh"
                variant="outline"
                size="sm"
                disabled={isPicking || ocrPhase === "preparing"}
                onPress={() => {
                  void handleCaptureFromCamera();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="camera"
                    androidName="photo-camera"
                    size={16}
                    color={colors.textPrimary}
                  />
                }
              />
            </View>
          </Card>
        ) : (
          <Card shadow="card" padding="md">
            <View
              style={{
                width: "100%",
                height: 220,
                borderRadius: radius.md,
                borderCurve: "continuous",
                backgroundColor: colors.surfaceMuted,
                borderWidth: 1,
                borderColor: colors.borderSubtle,
                overflow: "hidden",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Image
                source={{ uri: selectedImage.file.uri }}
                style={{ width: "100%", height: "100%" }}
                contentFit="contain"
                transition={150}
              />
            </View>

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing.sm,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText
                  variant="subhead"
                  numberOfLines={1}
                  style={{ fontWeight: "600" }}
                >
                  {selectedImage.file.name}
                </ThemedText>
                {imageMetaParts.length > 0 ? (
                  <ThemedText variant="caption" tone="muted" numberOfLines={1}>
                    {imageMetaParts.join(" · ")}
                  </ThemedText>
                ) : null}
              </View>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Xóa ảnh đã chọn"
                disabled={isOcrBusy}
                onPress={handleClearImage}
                hitSlop={8}
                style={({ pressed }) => ({
                  minWidth: 40,
                  minHeight: 40,
                  borderRadius: radius.full,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? colors.surfaceMuted : "transparent",
                  opacity: isOcrBusy ? 0.5 : 1,
                })}
              >
                <PlatformIcon
                  iosName="trash"
                  androidName="delete-outline"
                  size={20}
                  color={colors.textSecondary}
                />
              </Pressable>
            </View>

            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
              <Button
                title="Đổi ảnh"
                variant="outline"
                size="sm"
                disabled={isPicking || isOcrBusy}
                onPress={() => {
                  void handlePickFromLibrary();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="photo"
                    androidName="photo-library"
                    size={16}
                    color={colors.textPrimary}
                  />
                }
              />
              <Button
                title="Chụp lại"
                variant="outline"
                size="sm"
                disabled={isPicking || isOcrBusy}
                onPress={() => {
                  void handleCaptureFromCamera();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="camera"
                    androidName="photo-camera"
                    size={16}
                    color={colors.textPrimary}
                  />
                }
              />
            </View>

            {ocrPhase === "uploading" || ocrPhase === "recognizing" ? (
              <View style={{ gap: spacing.xs }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: spacing.xs,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
                    <ActivityIndicator size="small" color={accentColor} />
                    <ThemedText variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                      {ocrPhase === "uploading"
                        ? uploadPercent !== null
                          ? `Đang tải ảnh lên (${uploadPercent}%)...`
                          : "Đang tải ảnh lên..."
                        : "Đang nhận diện văn bản (OCR)..."}
                    </ThemedText>
                  </View>
                  <Button
                    title="Hủy"
                    variant="outline"
                    size="sm"
                    onPress={handleCancelOcr}
                  />
                </View>

                {ocrPhase === "uploading" && uploadPercent !== null ? (
                  <View
                    style={{
                      height: 4,
                      borderRadius: radius.full,
                      backgroundColor: colors.surfaceMuted,
                      overflow: "hidden",
                    }}
                  >
                    <View
                      style={{
                        height: "100%",
                        width: `${uploadPercent}%`,
                        backgroundColor: colors.primary,
                      }}
                    />
                  </View>
                ) : null}
              </View>
            ) : (
              <Button
                title={ocrText.trim() ? "Quét lại văn bản" : "Nhận diện văn bản"}
                variant="primary"
                size="md"
                fullWidth
                disabled={isBusy || isPicking}
                onPress={() => {
                  void handleRunOcr();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="text.viewfinder"
                    androidName="document-scanner"
                    size={18}
                    color={colors.onPrimary}
                  />
                }
              />
            )}

            {ocrError ? (
              <View
                style={{
                  backgroundColor:
                    ocrPhase === "cancelled" ? colors.surfaceMuted : colors.errorBg,
                  borderRadius: radius.md,
                  borderCurve: "continuous",
                  padding: spacing.sm,
                  gap: 4,
                }}
              >
                <ThemedText
                  variant="caption"
                  tone={ocrPhase === "cancelled" ? "secondary" : "error"}
                >
                  {ocrError}
                </ThemedText>
                {ocrError.includes("Không tìm thấy văn bản") ? (
                  <ThemedText variant="caption" tone="muted">
                    Mẹo: Hãy chọn ảnh chụp thẳng, rõ chữ và đủ ánh sáng.
                  </ThemedText>
                ) : null}
              </View>
            ) : null}
          </Card>
        )}

        {(ocrPhase === "success" || trimmedOcr.length > 0) ? (
          <Card shadow="none" padding="md">
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing.xs,
              }}
            >
              <ThemedText variant="label" tone="secondary">
                VĂN BẢN NHẬN DIỆN (CÓ THỂ SỬA)
              </ThemedText>
              <ThemedText variant="caption" tone="muted">
                {ocrText.length}/{MAX_TEXT_LENGTH}
              </ThemedText>
            </View>

            <TextInput
              value={ocrText}
              onChangeText={setOcrText}
              multiline
              maxLength={MAX_TEXT_LENGTH}
              placeholder="Văn bản OCR sẽ hiển thị tại đây để bạn kiểm tra hoặc chỉnh sửa..."
              placeholderTextColor={colors.textMuted}
              textAlignVertical="top"
              editable={!isOcrBusy}
              style={{
                minHeight: 110,
                padding: spacing.sm,
                borderRadius: radius.md,
                borderCurve: "continuous",
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceMuted,
                color: colors.textPrimary,
                fontSize: 15,
                lineHeight: 22,
              }}
            />

            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: spacing.xs,
              }}
            >
              <View style={{ flexDirection: "row", gap: spacing.xs }}>
                <Button
                  title={copiedOcrNotice ? "Đã chép" : "Sao chép"}
                  variant={copiedOcrNotice ? "secondary" : "outline"}
                  size="sm"
                  disabled={!trimmedOcr}
                  onPress={() => {
                    void handleCopyOcrText();
                  }}
                  leftIcon={
                    <PlatformIcon
                      iosName={copiedOcrNotice ? "checkmark" : "doc.on.doc"}
                      androidName={copiedOcrNotice ? "check" : "content-copy"}
                      size={16}
                      color={
                        copiedOcrNotice
                          ? colors.primaryTextOnSoft
                          : colors.textPrimary
                      }
                    />
                  }
                />
                <Button
                  title="Xóa chữ"
                  variant="ghost"
                  size="sm"
                  disabled={!ocrText || isBusy}
                  onPress={() => {
                    translateSeqRef.current += 1;
                    translateAbortRef.current?.abort();
                    void stopTtsRef.current();
                    setOcrText("");
                    setTranslationResult(null);
                    setLastTranslatedSourceText("");
                    setTranslationError(null);
                    setTranslatePhase("idle");
                  }}
                />
              </View>

              {isTranslating ? (
                <Button
                  title="Hủy dịch"
                  variant="outline"
                  size="sm"
                  onPress={handleCancelTranslation}
                />
              ) : (
                <Button
                  title={hasUnappliedOcrEdits ? "Dịch văn bản" : "Dịch lại"}
                  variant={hasUnappliedOcrEdits ? "primary" : "secondary"}
                  size="sm"
                  disabled={!trimmedOcr || isOcrBusy}
                  onPress={() => {
                    void runTranslation(ocrText, sourceLanguage, targetLanguage);
                  }}
                  leftIcon={
                    <PlatformIcon
                      iosName="globe"
                      androidName="translate"
                      size={16}
                      color={
                        hasUnappliedOcrEdits
                          ? colors.onPrimary
                          : colors.primaryTextOnSoft
                      }
                    />
                  }
                />
              )}
            </View>
          </Card>
        ) : null}

        {isTranslating ? (
          <Card shadow="none" padding="md">
            <View style={{ gap: spacing.xs }}>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.xs,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs, flex: 1 }}>
                  <ActivityIndicator size="small" color={accentColor} />
                  <ThemedText variant="subhead" tone="accent" style={{ fontWeight: "600", flex: 1 }}>
                    {translateProgress && translateProgress.totalChunks > 1
                      ? `Đang dịch phân đoạn ${Math.min(translateProgress.completedChunks + 1, translateProgress.totalChunks)}/${translateProgress.totalChunks}...`
                      : sourceLanguage === "auto"
                        ? "Đang nhận diện ngôn ngữ & dịch bằng AI..."
                        : "Đang dịch bằng AI Zingua..."}
                  </ThemedText>
                </View>
                <Button
                  title="Hủy"
                  variant="outline"
                  size="sm"
                  onPress={handleCancelTranslation}
                />
              </View>

              {translateProgress && translateProgress.totalChunks > 1 ? (
                <View
                  style={{
                    height: 4,
                    borderRadius: radius.full,
                    backgroundColor: colors.surfaceMuted,
                    overflow: "hidden",
                  }}
                >
                  <View
                    style={{
                      height: "100%",
                      width: `${Math.min(
                        100,
                        Math.round(
                          (translateProgress.completedChunks /
                            translateProgress.totalChunks) *
                            100,
                        ),
                      )}%`,
                      backgroundColor: colors.primary,
                    }}
                  />
                </View>
              ) : null}
            </View>
          </Card>
        ) : null}

        {!translationResult && partialTranslationText.trim() ? (
          <Card shadow="card" padding="md" style={{ borderColor: colors.primarySoft }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing.xs,
              }}
            >
              <ThemedText variant="label" tone="accent" style={{ flex: 1 }}>
                {isTranslating
                  ? `BẢN DỊCH ĐANG CẬP NHẬT · ${getLanguageName(targetLanguage)}`
                  : `PHẦN ĐÃ DỊCH TRƯỚC KHI DỪNG · ${getLanguageName(targetLanguage)}`}
              </ThemedText>
              {translateProgress ? (
                <ThemedText variant="caption" tone="muted">
                  {translateProgress.completedChunks}/{translateProgress.totalChunks} phần
                </ThemedText>
              ) : null}
            </View>
            <ThemedText selectable variant="body">
              {partialTranslationText.trim()}
            </ThemedText>
          </Card>
        ) : null}

        {translationError && !isTranslating ? (
          <Card
            shadow="none"
            padding="md"
            style={{
              backgroundColor:
                translatePhase === "cancelled" ? colors.surfaceMuted : colors.errorBg,
              borderColor:
                translatePhase === "cancelled" ? colors.border : colors.errorBg,
            }}
          >
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing.sm,
              }}
            >
              <ThemedText
                variant="caption"
                tone={translatePhase === "cancelled" ? "secondary" : "error"}
                style={{ flex: 1 }}
              >
                {translationError}
              </ThemedText>
              {trimmedOcr ? (
                <Button
                  title="Thử lại"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    void runTranslation(ocrText, sourceLanguage, targetLanguage);
                  }}
                />
              ) : null}
            </View>
          </Card>
        ) : null}

        {translationResult ? (
          <Card shadow="card" padding="md" style={{ borderColor: colors.primarySoft }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                gap: spacing.xs,
              }}
            >
              <ThemedText variant="label" tone="accent">
                BẢN DỊCH · {getLanguageName(translationResult.targetLanguage)}
              </ThemedText>
              {detectedCode ? (
                <ThemedText variant="caption" tone="muted">
                  Từ {getLanguageName(detectedCode)}
                </ThemedText>
              ) : null}
            </View>

            {isSameDetectedAsTarget ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.xs,
                  backgroundColor: colors.warningBg,
                  borderRadius: radius.md,
                  paddingHorizontal: spacing.sm,
                  paddingVertical: spacing.xs,
                }}
              >
                <ThemedText variant="caption" tone="warning" style={{ flex: 1 }}>
                  Phát hiện {getLanguageName(translationResult.detectedLanguage)} trùng ngôn ngữ đích.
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
              {translationResult.translatedText}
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
                  disabled={isBusy}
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
                  title={copiedTransNotice ? "Đã chép" : "Sao chép"}
                  variant={copiedTransNotice ? "secondary" : "outline"}
                  size="sm"
                  disabled={isBusy}
                  onPress={() => {
                    void handleCopyTranslation();
                  }}
                  leftIcon={
                    <PlatformIcon
                      iosName={copiedTransNotice ? "checkmark" : "doc.on.doc"}
                      androidName={copiedTransNotice ? "check" : "content-copy"}
                      size={16}
                      color={
                        copiedTransNotice
                          ? colors.primaryTextOnSoft
                          : colors.textPrimary
                      }
                    />
                  }
                />
              </View>

              <Button
                title="Giải thích AI"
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

            {tts.errorMessage || tts.hintMessage ? (
              <ThemedText
                variant="caption"
                tone={tts.errorMessage ? "error" : "secondary"}
              >
                {tts.errorMessage ?? tts.hintMessage}
              </ThemedText>
            ) : null}
          </Card>
        ) : null}
      </ScrollView>

      <LanguagePickerModal
        visible={pickerMode !== null}
        mode={pickerMode ?? "target"}
        selectedSource={sourceLanguage}
        selectedTarget={targetLanguage}
        onSelectSource={handleSelectSourceLang}
        onSelectTarget={handleSelectTargetLang}
        onClose={() => setPickerMode(null)}
      />
    </KeyboardAvoidingView>
  );
}
