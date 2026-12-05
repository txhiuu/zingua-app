import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, TextInput, View } from "react-native";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import { StreamingDiagnosticCard } from "@/screens/settings/streaming-diagnostic-card";
import { ApiError } from "@/services/api-errors";
import { checkBackendHealth } from "@/services/health-api";
import { radius, spacing, useAppTheme } from "@/theme";
import {
  clearApiBaseUrlOverride,
  getApiBaseUrlOverride,
  getEnvApiBaseUrl,
  getLastHealthCheck,
  isLocalhostUrl,
  resolveEffectiveApiBaseUrl,
  saveApiBaseUrlOverride,
  saveLastHealthCheck,
  validateAndNormalizeBaseUrl,
  type StoredHealthCheckSummary,
} from "@/utils/storage";
import { getRecentTranslationTimings } from "@/utils/translation-cache";
import type { ResolvedBaseUrl } from "@/utils/url";

type ConnectionStatus =
  | "idle"
  | "testing"
  | "connected"
  | "failed"
  | "timeout";

interface HealthTestResult {
  status: ConnectionStatus;
  httpStatus: number | null;
  responseTimeMs: number | null;
  responseJson: string | null;
  errorDetail: string | null;
}

const INITIAL_RESULT: HealthTestResult = {
  status: "idle",
  httpStatus: null,
  responseTimeMs: null,
  responseJson: null,
  errorDetail: null,
};

function getStatusLabel(status: ConnectionStatus): string {
  switch (status) {
    case "idle":
      return "Chờ kiểm tra";
    case "testing":
      return "Đang kiểm tra";
    case "connected":
      return "Đã kết nối";
    case "failed":
      return "Lỗi kết nối";
    case "timeout":
      return "Hết giờ";
  }
}

export interface BackendConfigCardProps {
  onStorageStatusLoaded?: (status: string) => void;
}

export function BackendConfigCard({
  onStorageStatusLoaded,
}: BackendConfigCardProps) {
  const { colors, isDark } = useAppTheme();

  const [resolved, setResolved] = useState<ResolvedBaseUrl>({
    baseUrl: null,
    source: "unconfigured",
    configError: null,
  });
  const [urlInput, setUrlInput] = useState("");
  const [urlFeedback, setUrlFeedback] = useState<{
    kind: "error" | "success";
    text: string;
  } | null>(null);
  const [savingUrl, setSavingUrl] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [result, setResult] = useState<HealthTestResult>(INITIAL_RESULT);
  const [lastStoredCheck, setLastStoredCheck] =
    useState<StoredHealthCheckSummary | null>(null);

  const activeControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;

    async function hydrate() {
      const [effective, override, lastCheck] = await Promise.all([
        resolveEffectiveApiBaseUrl(),
        getApiBaseUrlOverride(),
        getLastHealthCheck(),
      ]);

      if (!mountedRef.current) return;

      setResolved(effective);
      setUrlInput(override ?? effective.baseUrl ?? "");
      onStorageStatusLoaded?.(
        lastCheck.available ? "Sẵn sàng" : "Không khả dụng",
      );
      if (lastCheck.summary) {
        setLastStoredCheck(lastCheck.summary);
      }
    }

    void hydrate();

    return () => {
      mountedRef.current = false;
      activeControllerRef.current?.abort();
    };
  }, [onStorageStatusLoaded]);

  async function runHealthTest(explicitBaseUrl?: string) {
    activeControllerRef.current?.abort();

    const targetUrl = explicitBaseUrl ?? resolved.baseUrl;
    if (!targetUrl) {
      setResult({
        status: "failed",
        httpStatus: null,
        responseTimeMs: null,
        responseJson: null,
        errorDetail:
          resolved.configError ??
          "Chưa cấu hình URL Backend. Nhập URL máy chủ và lưu lại.",
      });
      return;
    }

    const controller = new AbortController();
    activeControllerRef.current = controller;

    setResult({
      status: "testing",
      httpStatus: null,
      responseTimeMs: null,
      responseJson: null,
      errorDetail: null,
    });

    try {
      const check = await checkBackendHealth({
        baseUrl: targetUrl,
        signal: controller.signal,
      });

      if (!mountedRef.current || activeControllerRef.current !== controller) {
        return;
      }

      setResult({
        status: "connected",
        httpStatus: check.httpStatus,
        responseTimeMs: check.elapsedMs,
        responseJson: JSON.stringify(check.data, null, 2),
        errorDetail: null,
      });

      const summary: StoredHealthCheckSummary = {
        checkedAt: check.checkedAt,
        httpStatus: check.httpStatus,
        responseTimeMs: check.elapsedMs,
        baseUrl: check.baseUrl,
      };
      const saved = await saveLastHealthCheck(summary);
      if (saved && mountedRef.current) {
        setLastStoredCheck(summary);
      }
    } catch (error) {
      if (!mountedRef.current || activeControllerRef.current !== controller) {
        return;
      }

      if (error instanceof ApiError) {
        if (error.isCancelled) return;
        setResult({
          status: error.isTimeout ? "timeout" : "failed",
          httpStatus: error.status,
          responseTimeMs: null,
          responseJson: null,
          errorDetail: error.userMessage,
        });
        return;
      }

      setResult({
        status: "failed",
        httpStatus: null,
        responseTimeMs: null,
        responseJson: null,
        errorDetail: "Không thể kết nối máy chủ Backend.",
      });
    } finally {
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
      }
    }
  }

  async function handleSaveUrlAndTest() {
    const validated = validateAndNormalizeBaseUrl(urlInput);
    if (!validated.ok) {
      setUrlFeedback({ kind: "error", text: validated.error });
      return;
    }

    setSavingUrl(true);
    setUrlFeedback(null);

    try {
      const normalized = await saveApiBaseUrlOverride(validated.url);
      if (!mountedRef.current) return;

      const nextResolved: ResolvedBaseUrl = {
        baseUrl: normalized,
        source: "override",
        configError: null,
      };
      setResolved(nextResolved);
      setUrlInput(normalized);
      setUrlFeedback({ kind: "success", text: "Đã lưu URL máy chủ." });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(
        () => {},
      );
      await runHealthTest(normalized);
    } catch (error) {
      if (!mountedRef.current) return;
      setUrlFeedback({
        kind: "error",
        text:
          error instanceof Error
            ? error.message
            : "Không thể lưu URL vào AsyncStorage.",
      });
    } finally {
      if (mountedRef.current) {
        setSavingUrl(false);
      }
    }
  }

  async function handleResetToEnvDefault() {
    setSavingUrl(true);
    setUrlFeedback(null);
    try {
      await clearApiBaseUrlOverride();
      const envResolved = getEnvApiBaseUrl();
      if (!mountedRef.current) return;

      const nextResolved: ResolvedBaseUrl = envResolved.baseUrl
        ? { baseUrl: envResolved.baseUrl, source: "env", configError: null }
        : {
            baseUrl: null,
            source: "unconfigured",
            configError: envResolved.configError,
          };

      setResolved(nextResolved);
      setUrlInput(envResolved.baseUrl ?? "");
      setUrlFeedback({
        kind: "success",
        text: envResolved.baseUrl
          ? "Đã khôi phục URL mặc định."
          : "Đã xóa URL tùy chỉnh.",
      });
      if (envResolved.baseUrl) {
        await runHealthTest(envResolved.baseUrl);
      }
    } finally {
      if (mountedRef.current) {
        setSavingUrl(false);
      }
    }
  }

  const badgeColors = (() => {
    switch (result.status) {
      case "connected":
        return { bg: colors.successBg, fg: colors.successText };
      case "failed":
        return { bg: colors.errorBg, fg: colors.errorText };
      case "timeout":
      case "testing":
        return { bg: colors.warningBg, fg: colors.warningText };
      default:
        return {
          bg: colors.primarySoft,
          fg: isDark ? colors.primaryTextOnSoft : colors.primary,
        };
    }
  })();

  const envUrl = getEnvApiBaseUrl().baseUrl;
  const showLocalhostWarning =
    Boolean(resolved.baseUrl) &&
    Device.isDevice &&
    isLocalhostUrl(resolved.baseUrl!);
  const isTesting = result.status === "testing";
  const isRetryable =
    result.status === "failed" || result.status === "timeout";
  const recentTimings = showDiagnostics ? getRecentTranslationTimings() : [];

  return (
    <View style={{ gap: spacing.sm }}>
      <Card shadow="none" style={{ gap: spacing.sm }}>
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: spacing.sm,
          }}
        >
          <ThemedText variant="subhead" style={{ fontWeight: "700" }}>
            Máy chủ Backend
          </ThemedText>
          <View
            style={{
              paddingHorizontal: spacing.xs,
              paddingVertical: 3,
              borderRadius: radius.full,
              backgroundColor: badgeColors.bg,
            }}
          >
            <ThemedText
              variant="caption"
              style={{ color: badgeColors.fg, fontWeight: "600" }}
            >
              {getStatusLabel(result.status)}
            </ThemedText>
          </View>
        </View>

        <TextInput
          value={urlInput}
          onChangeText={(next) => {
            setUrlInput(next);
            if (urlFeedback) setUrlFeedback(null);
          }}
          placeholder={envUrl ?? "http://192.168.x.x:5001"}
          placeholderTextColor={colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          returnKeyType="done"
          accessibilityLabel="Backend Server URL"
          style={{
            minHeight: 46,
            backgroundColor: colors.surfaceElevated,
            borderColor:
              urlFeedback?.kind === "error" ? colors.error : colors.borderSubtle,
            borderWidth: 1,
            borderRadius: radius.md,
            borderCurve: "continuous",
            paddingHorizontal: spacing.sm,
            paddingVertical: spacing.xs,
            color: colors.textPrimary,
            fontFamily: Platform.select({
              ios: "Menlo",
              android: "monospace",
              default: "monospace",
            }),
            fontSize: 13,
          }}
        />

        {showLocalhostWarning ? (
          <ThemedText variant="caption" tone="warning">
            Thiết bị thật cần IP Wi-Fi LAN thay vì localhost/127.0.0.1.
          </ThemedText>
        ) : null}

        {urlFeedback ? (
          <ThemedText
            selectable
            variant="caption"
            tone={urlFeedback.kind === "error" ? "error" : "success"}
          >
            {urlFeedback.text}
          </ThemedText>
        ) : null}

        {result.errorDetail ? (
          <ThemedText selectable variant="caption" tone="error">
            {result.errorDetail}
          </ThemedText>
        ) : result.status === "connected" && result.responseTimeMs !== null ? (
          <ThemedText variant="caption" tone="success" tabularNums>
            HTTP {result.httpStatus} · {result.responseTimeMs} ms
          </ThemedText>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          <Button
            title={
              isTesting
                ? "Đang kiểm tra..."
                : isRetryable
                  ? "Thử lại"
                  : "Kiểm tra"
            }
            variant="primary"
            size="sm"
            loading={isTesting}
            onPress={() => {
              void runHealthTest();
            }}
            style={{ flexGrow: 1 }}
          />
          <Button
            title="Lưu URL"
            variant="outline"
            size="sm"
            loading={savingUrl}
            disabled={isTesting}
            onPress={() => {
              void handleSaveUrlAndTest();
            }}
          />
          {resolved.source === "override" ? (
            <Button
              title="Mặc định"
              variant="ghost"
              size="sm"
              disabled={savingUrl || isTesting}
              onPress={() => {
                void handleResetToEnvDefault();
              }}
            />
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showDiagnostics }}
          onPress={() => setShowDiagnostics((prev) => !prev)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingTop: spacing.xs,
            borderTopWidth: 1,
            borderTopColor: colors.borderSubtle,
            minHeight: 36,
          }}
        >
          <ThemedText variant="caption" tone="secondary" style={{ fontWeight: "600" }}>
            Chẩn đoán kỹ thuật
          </ThemedText>
          <PlatformIcon
            iosName={showDiagnostics ? "chevron.up" : "chevron.down"}
            androidName={
              showDiagnostics ? "keyboard-arrow-up" : "keyboard-arrow-down"
            }
            size={18}
            color={colors.textMuted}
          />
        </Pressable>

        {showDiagnostics ? (
          <View style={{ gap: spacing.xs }}>
            <ThemedText selectable variant="caption" tone="muted">
              Nguồn URL:{" "}
              {resolved.source === "override"
                ? "Override (AsyncStorage)"
                : resolved.source === "env"
                  ? "Mặc định (.env)"
                  : "Chưa cấu hình"}
            </ThemedText>

            {lastStoredCheck ? (
              <ThemedText selectable variant="caption" tone="muted" tabularNums>
                Lần cuối: {new Date(lastStoredCheck.checkedAt).toLocaleString()} ·
                HTTP {lastStoredCheck.httpStatus} ·{" "}
                {lastStoredCheck.responseTimeMs} ms
              </ThemedText>
            ) : null}

            {result.responseJson ? (
              <View
                style={{
                  backgroundColor: colors.surfaceElevated,
                  borderColor: colors.borderSubtle,
                  borderWidth: 1,
                  borderRadius: radius.sm,
                  padding: spacing.xs,
                }}
              >
                <ThemedText selectable variant="mono">
                  {result.responseJson}
                </ThemedText>
              </View>
            ) : null}

            {recentTimings.length > 0 ? (
              <View style={{ gap: 2 }}>
                <ThemedText variant="caption" tone="secondary" style={{ fontWeight: "600" }}>
                  Độ trễ các lượt dịch gần đây (không lưu nội dung)
                </ThemedText>
                {recentTimings.slice(0, 5).map((item) => (
                  <ThemedText
                    key={item.id}
                    variant="mono"
                    tone="muted"
                    tabularNums
                  >
                    {item.sourceLanguage}→{item.targetLanguage} · {item.elapsedMs}ms
                    {item.cacheHit ? " (cache)" : item.usedAutoDetect ? " (auto)" : ""}
                  </ThemedText>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>

      {showDiagnostics ? (
        <StreamingDiagnosticCard baseUrl={resolved.baseUrl} />
      ) : null}
    </View>
  );
}
