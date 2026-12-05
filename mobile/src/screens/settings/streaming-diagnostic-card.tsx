import { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/ui/themed-text";
import { ApiError } from "@/services/api-errors";
import { streamExplanation } from "@/services/explanation-api";
import { radius, spacing, useAppTheme } from "@/theme";
import type {
  ExplanationStreamMetrics,
  ExplanationStreamPhase,
} from "@/types/api";

const DIAGNOSTIC_PAYLOAD = {
  context: {
    mode: "pair" as const,
    originalText: "I want to improve my English every day.",
    translatedText: "Tôi muốn cải thiện khả năng tiếng Anh của mình mỗi ngày.",
    sourceLanguage: "en" as const,
    targetLanguage: "vi" as const,
  },
  question:
    "Giải thích ngắn gọn bằng tiếng Việt nghĩa và cấu trúc ngữ pháp của câu này.",
  history: [],
};

function getPhaseLabel(phase: ExplanationStreamPhase): string {
  switch (phase) {
    case "idle":
      return "Idle";
    case "connecting":
      return "Connecting";
    case "waiting_first_token":
      return "Waiting for first token";
    case "streaming":
      return "Receiving stream";
    case "completed":
      return "Completed";
    case "failed":
      return "Failed";
    case "cancelled":
      return "Cancelled";
  }
}

export interface StreamingDiagnosticCardProps {
  baseUrl: string | null;
}

export function StreamingDiagnosticCard({
  baseUrl,
}: StreamingDiagnosticCardProps) {
  const { colors, isDark } = useAppTheme();

  const [phase, setPhase] = useState<ExplanationStreamPhase>("idle");
  const [streamedText, setStreamedText] = useState("");
  const [metrics, setMetrics] = useState<ExplanationStreamMetrics | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [liveTokens, setLiveTokens] = useState(0);

  const controllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
    };
  }, []);

  const isRunning =
    phase === "connecting" ||
    phase === "waiting_first_token" ||
    phase === "streaming";

  async function handleStartDiagnostic() {
    if (isRunning) return;

    const controller = new AbortController();
    controllerRef.current = controller;

    setStreamedText("");
    setMetrics(null);
    setErrorDetail(null);
    setLiveTokens(0);
    setPhase("connecting");

    try {
      const result = await streamExplanation(
        DIAGNOSTIC_PAYLOAD,
        {
          onPhaseChange: (nextPhase) => {
            if (mountedRef.current) {
              setPhase(nextPhase);
            }
          },
          onEvent: (event) => {
            if (!mountedRef.current) return;
            if (event.type === "token") {
              setLiveTokens((prev) => prev + 1);
              setStreamedText((prev) => prev + event.text);
            }
          },
        },
        {
          signal: controller.signal,
          baseUrl: baseUrl ?? undefined,
        },
      );

      if (mountedRef.current) {
        setMetrics(result);
      }
    } catch (error) {
      if (!mountedRef.current) return;
      if (error instanceof ApiError) {
        setErrorDetail(error.userMessage);
      } else {
        setErrorDetail("Không thể hoàn tất kiểm thử stream NDJSON.");
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }

  function handleAbort() {
    controllerRef.current?.abort();
  }

  const badgeColors = (() => {
    switch (phase) {
      case "completed":
        return { bg: colors.successBg, fg: colors.successText };
      case "failed":
        return { bg: colors.errorBg, fg: colors.errorText };
      case "connecting":
      case "waiting_first_token":
      case "streaming":
      case "cancelled":
        return { bg: colors.warningBg, fg: colors.warningText };
      default:
        return {
          bg: colors.primarySoft,
          fg: isDark ? colors.primaryTextOnSoft : colors.primary,
        };
    }
  })();

  return (
    <Card variant="elevated">
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: spacing.sm,
        }}
      >
        <View style={{ flex: 1, gap: 2 }}>
          <ThemedText variant="title">Kiểm thử NDJSON Streaming</ThemedText>
          <ThemedText variant="caption" tone="secondary">
            Chẩn đoán Phase 4 cho POST /api/explanations/chat (qwen3:4b-instruct)
          </ThemedText>
        </View>

        <View
          style={{
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xxs,
            borderRadius: radius.full,
            backgroundColor: badgeColors.bg,
          }}
        >
          <ThemedText
            variant="caption"
            style={{ color: badgeColors.fg, fontWeight: "700" }}
          >
            {getPhaseLabel(phase)}
          </ThemedText>
        </View>
      </View>

      <ThemedText variant="caption" tone="muted">
        Chỉ gửi 1 luồng tại một thời điểm để bảo vệ lock AI trên Backend. Khi
        model chạy CPU có thể mất ~14s trước token đầu tiên.
      </ThemedText>

      <View style={{ flexDirection: "row", gap: spacing.xs }}>
        <Button
          title={isRunning ? "ĐANG STREAM..." : "TEST NDJSON STREAM"}
          onPress={() => {
            void handleStartDiagnostic();
          }}
          loading={isRunning}
          disabled={isRunning || !baseUrl}
          size="sm"
          style={{ flex: 1 }}
        />
        <Button
          title="Hủy stream"
          variant="outline"
          size="sm"
          disabled={!isRunning}
          onPress={handleAbort}
        />
      </View>

      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
        <View
          style={{
            flexBasis: "47%",
            flexGrow: 1,
            backgroundColor: colors.surface,
            borderColor: colors.borderSubtle,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.xs,
            gap: 2,
          }}
        >
          <ThemedText variant="caption" tone="muted">
            TTFT / Tổng thời gian
          </ThemedText>
          <ThemedText selectable variant="subhead" tabularNums style={{ fontWeight: "600" }}>
            {metrics
              ? `${metrics.ttftMs ?? "—"} ms / ${metrics.totalMs} ms`
              : "—"}
          </ThemedText>
        </View>

        <View
          style={{
            flexBasis: "47%",
            flexGrow: 1,
            backgroundColor: colors.surface,
            borderColor: colors.borderSubtle,
            borderWidth: 1,
            borderRadius: radius.md,
            padding: spacing.xs,
            gap: 2,
          }}
        >
          <ThemedText variant="caption" tone="muted">
            Tokens / Ký tự
          </ThemedText>
          <ThemedText selectable variant="subhead" tabularNums style={{ fontWeight: "600" }}>
            {metrics
              ? `${metrics.tokenEvents} tokens / ${metrics.charCount} chars`
              : `${liveTokens} tokens / ${streamedText.length} chars`}
          </ThemedText>
        </View>
      </View>

      {metrics ? (
        <ThemedText selectable variant="caption" tone="muted" tabularNums>
          Transport: {metrics.transport} · Chunks: {metrics.chunkCount} · Done
          (truncated: {String(metrics.truncated)}) · Server TTFT/Total:{" "}
          {metrics.serverFirstTokenMs ?? "—"} ms / {metrics.serverTotalMs ?? "—"} ms
        </ThemedText>
      ) : null}

      {errorDetail ? (
        <View
          style={{
            backgroundColor: colors.errorBg,
            borderRadius: radius.md,
            padding: spacing.sm,
          }}
        >
          <ThemedText selectable variant="caption" tone="error">
            {errorDetail}
          </ThemedText>
        </View>
      ) : null}

      <View
        style={{
          minHeight: 80,
          backgroundColor: colors.surface,
          borderColor: colors.border,
          borderWidth: 1,
          borderRadius: radius.md,
          borderCurve: "continuous",
          padding: spacing.sm,
        }}
      >
        <ThemedText selectable variant="subhead">
          {streamedText ||
            (phase === "waiting_first_token"
              ? "Đã kết nối stream (meta), đang đợi token đầu tiên từ qwen3:4b-instruct..."
              : phase === "connecting"
                ? "Đang mở kết nối POST /api/explanations/chat..."
                : "Nhấn TEST NDJSON STREAM để kiểm chứng streaming tiếng Việt UTF-8 trực tiếp trên thiết bị.")}
        </ThemedText>
      </View>
    </Card>
  );
}
