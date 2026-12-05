import * as Clipboard from "expo-clipboard";
import * as DocumentPicker from "expo-document-picker";
import * as Haptics from "expo-haptics";
import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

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
import {
  downloadTranslatedDocument,
  shareDownloadedDocument,
  streamDocumentTranslation,
  type DownloadedDocumentResult,
} from "@/services/document-api";
import { radius, spacing, useAppTheme } from "@/theme";
import type {
  DocumentBlock,
  TranslateDocumentData,
  UploadFileDescriptor,
} from "@/types/api";
import { resolveLocalFileSize } from "@/utils/local-file";
import {
  DOCUMENT_PICKER_MIME_TYPES,
  formatFileSize,
  validateDocumentUploadCandidate,
} from "@/utils/media-validation";

type DocumentPhase =
  | "idle"
  | "uploading"
  | "processing"
  | "completed"
  | "failed"
  | "cancelled";

type DownloadPhase = "idle" | "downloading" | "ready" | "failed";

interface SelectedDocumentState {
  file: UploadFileDescriptor;
  extension: ".pdf" | ".docx";
  size: number | null;
}

const PREVIEW_COLLAPSE_THRESHOLD = 1800;

export default function DocumentScreen() {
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

  const [selectedDoc, setSelectedDoc] =
    useState<SelectedDocumentState | null>(null);
  const [selectionError, setSelectionError] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  const [phase, setPhase] = useState<DocumentPhase>("idle");
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [stageMessage, setStageMessage] = useState<string | null>(null);
  const [streamProgress, setStreamProgress] = useState<{
    completedChunks: number;
    totalChunks: number;
    completedBlocks: number;
    totalBlocks: number;
    pageCount: number | null;
    detectedLanguage: TargetLanguageCode | null;
  } | null>(null);
  const [partialBlocks, setPartialBlocks] = useState<DocumentBlock[]>([]);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [result, setResult] = useState<TranslateDocumentData | null>(null);
  const [showFullText, setShowFullText] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const [downloadPhase, setDownloadPhase] = useState<DownloadPhase>("idle");
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [downloadedDoc, setDownloadedDoc] =
    useState<DownloadedDocumentResult | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const pickingRef = useRef(false);
  const inFlightTranslateRef = useRef(false);
  const translateAbortRef = useRef<AbortController | null>(null);
  const downloadAbortRef = useRef<AbortController | null>(null);
  const translateSeqRef = useRef(0);
  const downloadSeqRef = useRef(0);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tts = useTextToSpeech({
    targetLanguage: result?.targetLanguage ?? targetLanguage,
    text: result?.translatedText ?? "",
  });
  const stopTtsRef = useRef(tts.stop);
  useEffect(() => {
    stopTtsRef.current = tts.stop;
  }, [tts.stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      inFlightTranslateRef.current = false;
      translateAbortRef.current?.abort();
      downloadAbortRef.current?.abort();
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      void stopTtsRef.current();
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      return () => {
        if (translateAbortRef.current) {
          translateSeqRef.current += 1;
          translateAbortRef.current.abort();
          translateAbortRef.current = null;
          inFlightTranslateRef.current = false;
          if (mountedRef.current) {
            setPhase("cancelled");
            setUploadPercent(null);
            setTranslateError("Đã hủy dịch tài liệu do chuyển màn hình.");
          }
        }
        if (downloadAbortRef.current) {
          downloadSeqRef.current += 1;
          downloadAbortRef.current.abort();
          downloadAbortRef.current = null;
          if (mountedRef.current) {
            setDownloadPhase("idle");
            setDownloadPercent(null);
          }
        }
      };
    }, []),
  );

  function resetTranslationAndDownloadState() {
    translateSeqRef.current += 1;
    downloadSeqRef.current += 1;
    inFlightTranslateRef.current = false;
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    void stopTtsRef.current();

    setPhase("idle");
    setUploadPercent(null);
    setStageMessage(null);
    setStreamProgress(null);
    setPartialBlocks([]);
    setTranslateError(null);
    setResult(null);
    setShowFullText(false);
    setCopiedNotice(false);
    setDownloadPhase("idle");
    setDownloadPercent(null);
    setDownloadedDoc(null);
    setDownloadError(null);
  }

  async function handlePickDocument() {
    if (pickingRef.current) return;
    pickingRef.current = true;
    setIsPicking(true);
    setSelectionError(null);

    try {
      const pickerResult = await DocumentPicker.getDocumentAsync({
        type: [...DOCUMENT_PICKER_MIME_TYPES],
        copyToCacheDirectory: true,
        multiple: false,
      });

      if (!mountedRef.current || pickerResult.canceled || !pickerResult.assets?.[0]) {
        return;
      }

      const asset = pickerResult.assets[0];
      const realSize = resolveLocalFileSize(asset.uri, asset.size);
      const validation = validateDocumentUploadCandidate({
        uri: asset.uri,
        name: asset.name,
        mimeType: asset.mimeType,
        size: realSize,
      });

      if (!validation.ok) {
        setSelectionError(validation.error);
        return;
      }

      resetTranslationAndDownloadState();
      setSelectedDoc({
        file: validation.file,
        extension: validation.extension,
        size: validation.size,
      });
      Haptics.selectionAsync().catch(() => {});
    } catch {
      if (mountedRef.current) {
        setSelectionError("Không thể mở trình chọn tài liệu trên thiết bị.");
      }
    } finally {
      pickingRef.current = false;
      if (mountedRef.current) {
        setIsPicking(false);
      }
    }
  }

  function handleClearDocument() {
    Haptics.selectionAsync().catch(() => {});
    resetTranslationAndDownloadState();
    setSelectedDoc(null);
    setSelectionError(null);
  }

  async function runDocumentTranslation(
    doc: SelectedDocumentState,
    srcLang: SourceLanguageCode,
    tgtLang: TargetLanguageCode,
  ) {
    if (srcLang !== "auto" && srcLang === tgtLang) {
      setTranslateError("Ngôn ngữ nguồn và đích phải khác nhau.");
      return;
    }

    if (
      inFlightTranslateRef.current ||
      phase === "uploading" ||
      phase === "processing"
    ) {
      return;
    }

    inFlightTranslateRef.current = true;
    const seq = ++translateSeqRef.current;
    downloadSeqRef.current += 1;
    translateAbortRef.current?.abort();
    downloadAbortRef.current?.abort();
    void stopTtsRef.current();

    const controller = new AbortController();
    translateAbortRef.current = controller;

    setPhase("uploading");
    setUploadPercent(0);
    setStageMessage(null);
    setStreamProgress(null);
    setPartialBlocks([]);
    setTranslateError(null);
    setResult(null);
    setShowFullText(false);
    setDownloadedDoc(null);
    setDownloadPhase("idle");
    setDownloadError(null);
    setCopiedNotice(false);

    try {
      const data = await streamDocumentTranslation(
        {
          file: doc.file,
          sourceLanguage: srcLang,
          targetLanguage: tgtLang,
        },
        {
          onUploadProgress: (progress) => {
            if (!mountedRef.current || seq !== translateSeqRef.current) return;
            if (progress.percent !== null && progress.percent >= 100) {
              setUploadPercent(100);
              setPhase("processing");
            } else {
              setUploadPercent(progress.percent);
            }
          },
          onEvent: (event) => {
            if (!mountedRef.current || seq !== translateSeqRef.current) return;
            if (event.type === "stage") {
              setPhase("processing");
              setStageMessage(event.message);
              return;
            }
            if (event.type === "meta") {
              setPhase("processing");
              setStreamProgress({
                completedChunks: 0,
                totalChunks: event.totalChunks,
                completedBlocks: 0,
                totalBlocks: event.totalBlocks,
                pageCount: event.pageCount,
                detectedLanguage: event.detectedLanguage,
              });
              setStageMessage(
                event.totalChunks > 1
                  ? `Đang dịch phân đoạn 1/${event.totalChunks} (${event.totalBlocks} đoạn)...`
                  : `Đang dịch ${event.totalBlocks} đoạn văn bản...`,
              );
              return;
            }
            if (event.type === "chunk") {
              setPhase("processing");
              setPartialBlocks((prev) => [...prev, ...event.blocks]);
              setStreamProgress((prev) => ({
                completedChunks: event.completedChunks,
                totalChunks: event.totalChunks,
                completedBlocks: event.completedBlocks,
                totalBlocks: event.totalBlocks,
                pageCount: prev?.pageCount ?? null,
                detectedLanguage: prev?.detectedLanguage ?? null,
              }));
              setStageMessage(
                event.completedBlocks < event.totalBlocks
                  ? `Đã dịch ${event.completedBlocks}/${event.totalBlocks} đoạn (phần ${event.completedChunks}/${event.totalChunks})...`
                  : "Đang hoàn tất ghép tài liệu và lưu lịch sử...",
              );
            }
          },
        },
        {
          signal: controller.signal,
        },
      );

      if (!mountedRef.current || seq !== translateSeqRef.current) {
        return;
      }

      setResult(data);
      setPartialBlocks([]);
      setShowFullText(false);
      setPhase("completed");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
    } catch (error) {
      if (!mountedRef.current || seq !== translateSeqRef.current) {
        return;
      }

      if (error instanceof ApiError) {
        if (error.isCancelled) {
          setPhase("cancelled");
          setTranslateError("Đã hủy tải lên và dịch tài liệu.");
          return;
        }
        setPhase("failed");
        setTranslateError(error.userMessage);
        return;
      }

      setPhase("failed");
      setTranslateError("Không thể dịch tài liệu lúc này. Vui lòng thử lại.");
    } finally {
      if (translateAbortRef.current === controller) {
        translateAbortRef.current = null;
        inFlightTranslateRef.current = false;
      }
    }
  }

  function handleCancelTranslation() {
    translateSeqRef.current += 1;
    inFlightTranslateRef.current = false;
    translateAbortRef.current?.abort();
    translateAbortRef.current = null;
    setPhase("cancelled");
    setUploadPercent(null);
    setTranslateError("Đã hủy dịch tài liệu.");
  }

  async function handleDownloadAndShare() {
    if (!result?.historyId || downloadPhase === "downloading") {
      return;
    }

    setDownloadError(null);

    if (downloadedDoc) {
      try {
        await shareDownloadedDocument(downloadedDoc);
        return;
      } catch (error) {
        if (error instanceof ApiError) {
          setDownloadError(error.userMessage);
          return;
        }
        // Cache file might have been purged by OS; fall through to re-download cleanly
      }
    }

    const seq = ++downloadSeqRef.current;
    downloadAbortRef.current?.abort();
    const controller = new AbortController();
    downloadAbortRef.current = controller;

    setDownloadPhase("downloading");
    setDownloadPercent(null);

    try {
      const downloaded = await downloadTranslatedDocument(
        result.historyId,
        result.fileName,
        {
          signal: controller.signal,
          onProgress: (progress) => {
            if (!mountedRef.current || seq !== downloadSeqRef.current) return;
            setDownloadPercent(progress.percent);
          },
        },
      );

      if (!mountedRef.current || seq !== downloadSeqRef.current) {
        return;
      }

      setDownloadedDoc(downloaded);
      setDownloadPhase("ready");
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );

      await shareDownloadedDocument(downloaded);
    } catch (error) {
      if (!mountedRef.current || seq !== downloadSeqRef.current) {
        return;
      }

      if (error instanceof ApiError) {
        if (error.isCancelled) {
          setDownloadPhase("idle");
          setDownloadError("Đã hủy tải file dịch.");
          return;
        }
        setDownloadPhase("failed");
        setDownloadError(error.userMessage);
        return;
      }

      setDownloadPhase("failed");
      setDownloadError(
        "Không thể tải hoặc mở hộp thoại chia sẻ file dịch trên thiết bị.",
      );
    } finally {
      if (downloadAbortRef.current === controller) {
        downloadAbortRef.current = null;
      }
    }
  }

  function handleCancelDownload() {
    downloadSeqRef.current += 1;
    downloadAbortRef.current?.abort();
    downloadAbortRef.current = null;
    setDownloadPhase("idle");
    setDownloadPercent(null);
    setDownloadError("Đã hủy tải file dịch.");
  }

  async function handleCopyTranslatedText() {
    if (!result?.translatedText) return;
    try {
      await Clipboard.setStringAsync(result.translatedText);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      setCopiedNotice(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setCopiedNotice(false);
      }, 2000);
    } catch {
      setDownloadError("Không thể sao chép toàn bộ bản dịch vào bộ nhớ tạm.");
    }
  }

  function handleOpenExplanation() {
    if (!result?.translatedText) return;
    void stopTtsRef.current();
    const combinedOriginal = (result.blocks ?? [])
      .map((block) => block.originalText?.trim() ?? "")
      .filter(Boolean)
      .join("\n\n");

    const sourceSample = (combinedOriginal || result.fileName).slice(
      0,
      MAX_TEXT_LENGTH,
    );
    const translatedSample = result.translatedText.slice(0, MAX_TEXT_LENGTH);

    router.push({
      pathname: "/explanation",
      params: {
        mode: "pair",
        originalText: sourceSample,
        translatedText: translatedSample,
        sourceLanguage: result.sourceLanguage,
        targetLanguage: result.targetLanguage,
      },
    });
  }

  const isTranslating = phase === "uploading" || phase === "processing";
  const isDownloading = downloadPhase === "downloading";

  const formattedSelectedSize = formatFileSize(selectedDoc?.size);
  const warnings = Array.isArray(result?.warnings)
    ? result.warnings.filter((w) => typeof w === "string" && w.trim().length > 0)
    : [];

  const fullTranslatedText = result?.translatedText ?? "";
  const isLongResult = fullTranslatedText.length > PREVIEW_COLLAPSE_THRESHOLD;
  const displayedText =
    isLongResult && !showFullText
      ? `${fullTranslatedText.slice(0, PREVIEW_COLLAPSE_THRESHOLD).trimEnd()}...`
      : fullTranslatedText;

  const partialTranslatedText = partialBlocks
    .map((b) => b.translatedText?.trim() ?? "")
    .filter(Boolean)
    .join("\n\n");
  const chunkProgressRatio =
    streamProgress && streamProgress.totalBlocks > 0
      ? Math.min(
          100,
          Math.round(
            (streamProgress.completedBlocks / streamProgress.totalBlocks) * 100,
          ),
        )
      : null;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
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
        detectedSourceCode={
          result?.stats?.detectedLanguage
            ? (result.stats.detectedLanguage as TargetLanguageCode)
            : result?.sourceLanguage && result.sourceLanguage !== "auto"
              ? (result.sourceLanguage as TargetLanguageCode)
              : streamProgress?.detectedLanguage ?? null
        }
        disabled={isTranslating}
        onPressSource={() => setPickerMode("source")}
        onPressTarget={() => setPickerMode("target")}
        onSwap={() => {
          swapLanguages();
        }}
      />

      {selectionError ? (
        <Card
          shadow="none"
          style={{
            backgroundColor: colors.errorBg,
            borderColor: colors.errorBg,
            padding: spacing.sm,
          }}
        >
          <ThemedText variant="caption" tone="error">
            {selectionError}
          </ThemedText>
        </Card>
      ) : null}

      {!selectedDoc ? (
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
            <PlatformIcon
              iosName="doc.badge.arrow.up"
              androidName="upload-file"
              size={26}
              color={accentColor}
            />
          </View>

          <View style={{ alignItems: "center", gap: spacing.xxs }}>
            <ThemedText variant="title">Tải tài liệu DOCX / PDF</ThemedText>
            <ThemedText
              variant="caption"
              tone="secondary"
              style={{ textAlign: "center" }}
            >
              Giữ cấu trúc văn bản · Tối đa 20 MB · Hỗ trợ DOCX, PDF văn bản & OCR PDF scan
            </ThemedText>
          </View>

          <Button
            title="Chọn tài liệu"
            variant="primary"
            size="sm"
            disabled={isPicking}
            onPress={() => {
              void handlePickDocument();
            }}
            leftIcon={
              <PlatformIcon
                iosName="folder"
                androidName="folder-open"
                size={16}
                color={colors.onPrimary}
              />
            }
          />
        </Card>
      ) : (
        <Card shadow="card" padding="md">
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
            }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: radius.md,
                borderCurve: "continuous",
                backgroundColor:
                  selectedDoc.extension === ".pdf"
                    ? colors.errorBg
                    : colors.primarySoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ThemedText
                variant="caption"
                style={{
                  fontWeight: "700",
                  color:
                    selectedDoc.extension === ".pdf"
                      ? colors.errorText
                      : accentColor,
                }}
              >
                {selectedDoc.extension === ".pdf" ? "PDF" : "DOCX"}
              </ThemedText>
            </View>

            <View style={{ flex: 1, gap: 2 }}>
              <ThemedText
                variant="subhead"
                numberOfLines={2}
                style={{ fontWeight: "600" }}
              >
                {selectedDoc.file.name}
              </ThemedText>
              <ThemedText variant="caption" tone="muted">
                {formattedSelectedSize
                  ? `${selectedDoc.extension.toUpperCase().slice(1)} · ${formattedSelectedSize}`
                  : selectedDoc.extension.toUpperCase().slice(1)}
              </ThemedText>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Xóa tài liệu đã chọn"
              disabled={isTranslating}
              onPress={handleClearDocument}
              hitSlop={8}
              style={({ pressed }) => ({
                minWidth: 40,
                minHeight: 40,
                borderRadius: radius.full,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: pressed ? colors.surfaceMuted : "transparent",
                opacity: isTranslating ? 0.5 : 1,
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

          <View style={{ flexDirection: "row", gap: spacing.xs }}>
            <Button
              title="Đổi tệp"
              variant="outline"
              size="sm"
              disabled={isPicking || isTranslating}
              onPress={() => {
                void handlePickDocument();
              }}
              leftIcon={
                <PlatformIcon
                  iosName="folder"
                  androidName="folder-open"
                  size={16}
                  color={colors.textPrimary}
                />
              }
            />
          </View>

          {isTranslating ? (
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
                  <ThemedText
                    variant="caption"
                    tone="accent"
                    style={{ fontWeight: "600", flex: 1 }}
                  >
                    {phase === "uploading"
                      ? uploadPercent !== null
                        ? `Đang tải tệp lên (${uploadPercent}%)...`
                        : "Đang tải tệp lên..."
                      : stageMessage ?? "Đang phân tích & dịch tài liệu bằng AI..."}
                  </ThemedText>
                </View>

                <Button
                  title="Hủy"
                  variant="outline"
                  size="sm"
                  onPress={handleCancelTranslation}
                />
              </View>

              {phase === "uploading" && uploadPercent !== null ? (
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
              ) : phase === "processing" && chunkProgressRatio !== null ? (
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
                      width: `${chunkProgressRatio}%`,
                      backgroundColor: colors.primary,
                    }}
                  />
                </View>
              ) : null}

              {phase === "processing" ? (
                <ThemedText variant="caption" tone="muted">
                  {partialBlocks.length > 0
                    ? "Bản dịch đang hiển thị từng phần ngay bên dưới trong khi các đoạn còn lại tiếp tục được dịch."
                    : "Phần dịch đầu tiên sẽ hiển thị ngay khi phân đoạn đầu hoàn tất."}
                </ThemedText>
              ) : null}
            </View>
          ) : (
            <Button
              title={result ? "Dịch lại tài liệu" : "Dịch tài liệu"}
              variant="primary"
              size="md"
              fullWidth
              disabled={isPicking || isDownloading}
              onPress={() => {
                void runDocumentTranslation(
                  selectedDoc,
                  sourceLanguage,
                  targetLanguage,
                );
              }}
              leftIcon={
                <PlatformIcon
                  iosName="globe"
                  androidName="translate"
                  size={18}
                  color={colors.onPrimary}
                />
              }
            />
          )}

          {translateError && !isTranslating ? (
            <View
              style={{
                backgroundColor:
                  phase === "cancelled" ? colors.surfaceMuted : colors.errorBg,
                borderRadius: radius.md,
                borderCurve: "continuous",
                padding: spacing.sm,
                gap: spacing.xs,
              }}
            >
              <ThemedText
                variant="caption"
                tone={phase === "cancelled" ? "secondary" : "error"}
              >
                {translateError}
              </ThemedText>
              <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                <Button
                  title="Thử lại"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    void runDocumentTranslation(
                      selectedDoc,
                      sourceLanguage,
                      targetLanguage,
                    );
                  }}
                />
              </View>
            </View>
          ) : null}
        </Card>
      )}

      {!result && partialTranslatedText ? (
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
                ? `ĐANG HIỂN THỊ TỪNG PHẦN · ${getLanguageName(targetLanguage)}`
                : `PHẦN ĐÃ DỊCH TRƯỚC KHI DỪNG · ${getLanguageName(targetLanguage)}`}
            </ThemedText>
            <ThemedText variant="caption" tone="muted">
              {streamProgress
                ? `${streamProgress.completedBlocks}/${streamProgress.totalBlocks} đoạn`
                : `${partialBlocks.length} đoạn`}
            </ThemedText>
          </View>

          {!isTranslating ? (
            <ThemedText variant="caption" tone="secondary">
              Tài liệu chưa hoàn tất toàn bộ phân đoạn. Bấm &quot;Thử lại&quot; để tiếp tục nhanh từ bộ nhớ đệm.
            </ThemedText>
          ) : null}

          <ThemedText selectable variant="body">
            {partialTranslatedText}
          </ThemedText>
        </Card>
      ) : null}

      {result ? (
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
              BẢN DỊCH TÀI LIỆU · {getLanguageName(result.targetLanguage)}
            </ThemedText>
            <ThemedText variant="caption" tone="muted">
              {result.stats?.pageCount
                ? `${result.stats.pageCount} trang · ${result.blocks.length} đoạn`
                : result.blocks.length > 0
                  ? `${result.blocks.length} đoạn`
                  : getLanguageName(result.sourceLanguage)}
            </ThemedText>
          </View>

          {warnings.length > 0 ? (
            <View
              style={{
                backgroundColor: colors.warningBg,
                borderRadius: radius.md,
                borderCurve: "continuous",
                padding: spacing.sm,
                gap: 4,
              }}
            >
              {warnings.map((warning, index) => (
                <View
                  key={`${index}-${warning.slice(0, 24)}`}
                  style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.xs }}
                >
                  <PlatformIcon
                    iosName="exclamationmark.triangle"
                    androidName="warning-amber"
                    size={15}
                    color={colors.warning}
                  />
                  <ThemedText variant="caption" tone="warning" style={{ flex: 1 }}>
                    {warning}
                  </ThemedText>
                </View>
              ))}
            </View>
          ) : null}

          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              alignItems: "center",
              gap: spacing.xs,
              paddingBottom: spacing.xs,
              borderBottomWidth: 1,
              borderBottomColor: colors.borderSubtle,
            }}
          >
            {isDownloading ? (
              <Button
                title={
                  downloadPercent !== null
                    ? `Đang tải (${downloadPercent}%) · Hủy`
                    : "Đang tải file · Hủy"
                }
                variant="outline"
                size="sm"
                onPress={handleCancelDownload}
              />
            ) : (
              <Button
                title={downloadedDoc ? "Chia sẻ file dịch" : "Tải & chia sẻ file"}
                variant="primary"
                size="sm"
                disabled={isTranslating}
                onPress={() => {
                  void handleDownloadAndShare();
                }}
                leftIcon={
                  <PlatformIcon
                    iosName="square.and.arrow.up"
                    androidName="file-download"
                    size={16}
                    color={colors.onPrimary}
                  />
                }
              />
            )}

            <Button
              title={copiedNotice ? "Đã chép" : "Sao chép"}
              variant={copiedNotice ? "secondary" : "outline"}
              size="sm"
              disabled={isTranslating}
              onPress={() => {
                void handleCopyTranslatedText();
              }}
              leftIcon={
                <PlatformIcon
                  iosName={copiedNotice ? "checkmark" : "doc.on.doc"}
                  androidName={copiedNotice ? "check" : "content-copy"}
                  size={16}
                  color={
                    copiedNotice ? colors.primaryTextOnSoft : colors.textPrimary
                  }
                />
              }
            />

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

          {downloadError ? (
            <View
              style={{
                backgroundColor: colors.errorBg,
                borderRadius: radius.md,
                padding: spacing.sm,
              }}
            >
              <ThemedText variant="caption" tone="error">
                {downloadError}
              </ThemedText>
            </View>
          ) : downloadedDoc ? (
            <ThemedText variant="caption" tone="success">
              Đã sẵn sàng tệp {downloadedDoc.fileName} (
              {formatFileSize(downloadedDoc.size) ?? "đã lưu cache"}).
            </ThemedText>
          ) : null}

          {tts.errorMessage || tts.hintMessage ? (
            <ThemedText
              variant="caption"
              tone={tts.errorMessage ? "error" : "secondary"}
            >
              {tts.errorMessage ?? tts.hintMessage}
            </ThemedText>
          ) : null}

          <ThemedText selectable variant="body">
            {displayedText}
          </ThemedText>

          {isLongResult ? (
            <View style={{ flexDirection: "row", justifyContent: "flex-start" }}>
              <Button
                title={showFullText ? "Thu gọn nội dung" : "Xem toàn bộ văn bản"}
                variant="ghost"
                size="sm"
                onPress={() => setShowFullText((prev) => !prev)}
              />
            </View>
          ) : null}
        </Card>
      ) : null}

      <LanguagePickerModal
        visible={pickerMode !== null}
        mode={pickerMode ?? "target"}
        selectedSource={sourceLanguage}
        selectedTarget={targetLanguage}
        onSelectSource={(code: SourceLanguageCode) => {
          selectSource(code);
        }}
        onSelectTarget={(code: TargetLanguageCode) => {
          selectTarget(code);
        }}
        onClose={() => setPickerMode(null)}
      />
    </ScrollView>
  );
}
