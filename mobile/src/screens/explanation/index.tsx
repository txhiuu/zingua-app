import { useLocalSearchParams } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StateView } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { getLanguageName } from "@/constants/languages";
import { radius, spacing, useAppTheme } from "@/theme";

const SUGGESTED_PROMPTS = [
  "Giải thích đoạn này",
  "Từ vựng quan trọng",
  "Ví dụ tương tự",
] as const;

function readSingleParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default function ExplanationModalScreen() {
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  const params = useLocalSearchParams<{
    mode?: string;
    originalText?: string;
    translatedText?: string;
    sourceLanguage?: string;
    targetLanguage?: string;
  }>();

  const originalText = readSingleParam(params.originalText).trim();
  const translatedText = readSingleParam(params.translatedText).trim();
  const sourceLanguage = readSingleParam(params.sourceLanguage).trim();
  const targetLanguage = readSingleParam(params.targetLanguage).trim();
  const hasContext = Boolean(originalText && translatedText);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        style={{ flex: 1 }}
        contentContainerStyle={{
          padding: spacing.md,
          gap: spacing.md,
          paddingBottom: spacing.md,
        }}
      >
        {hasContext ? (
          <Card shadow="none" style={{ gap: spacing.xs }}>
            {sourceLanguage && targetLanguage ? (
              <ThemedText variant="caption" tone="accent" style={{ fontWeight: "600" }}>
                {getLanguageName(sourceLanguage)} →{" "}
                {getLanguageName(targetLanguage)}
              </ThemedText>
            ) : null}
            <ThemedText selectable variant="subhead" style={{ fontWeight: "600" }}>
              {originalText.slice(0, 1200)}
            </ThemedText>
            <ThemedText selectable variant="subhead" tone="secondary">
              {translatedText.slice(0, 1200)}
            </ThemedText>
          </Card>
        ) : null}

        <StateView
          compact
          kind="empty"
          iosIcon="sparkles"
          androidIcon="auto-awesome"
          title="Trợ lý giải thích AI"
          description="Tính năng hỏi đáp ngữ pháp và từ vựng theo ngữ cảnh sẽ mở trong bản cập nhật tới."
        />

        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          {SUGGESTED_PROMPTS.map((prompt) => (
            <View
              key={prompt}
              style={{
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: radius.full,
                paddingHorizontal: spacing.sm,
                paddingVertical: spacing.xs,
              }}
            >
              <ThemedText variant="caption" tone="secondary">
                {prompt}
              </ThemedText>
            </View>
          ))}
        </View>
      </ScrollView>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: colors.border,
          backgroundColor: colors.surface,
          paddingHorizontal: spacing.md,
          paddingTop: spacing.sm,
          paddingBottom: insets.bottom + spacing.sm,
          gap: spacing.xs,
        }}
      >
        <View
          style={{
            minHeight: 44,
            borderRadius: radius.md,
            borderCurve: "continuous",
            borderWidth: 1,
            borderColor: colors.borderSubtle,
            backgroundColor: colors.surfaceElevated,
            paddingHorizontal: spacing.sm,
            justifyContent: "center",
          }}
        >
          <ThemedText variant="subhead" tone="muted">
            Đặt câu hỏi về bản dịch...
          </ThemedText>
        </View>
        <Button
          title="Hỏi AI (Sắp ra mắt)"
          variant="primary"
          size="sm"
          disabled
          fullWidth
        />
      </View>
    </View>
  );
}
