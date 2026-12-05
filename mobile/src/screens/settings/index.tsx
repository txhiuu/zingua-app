import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Haptics from "expo-haptics";
import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Card } from "@/components/ui/card";
import { ThemedText } from "@/components/ui/themed-text";
import {
  DEFAULT_TEXT_SOURCE_LANGUAGE,
  DEFAULT_TEXT_TARGET_LANGUAGE,
  getLanguageName,
} from "@/constants/languages";
import { BackendConfigCard } from "@/screens/settings/backend-config-card";
import { radius, spacing, useAppTheme, type ThemePreference } from "@/theme";
import {
  getTranslationLanguagePreferences,
  saveTranslationLanguagePreferences,
  type TranslationLanguagePreferences,
} from "@/utils/storage";

const THEME_OPTIONS: readonly {
  value: ThemePreference;
  label: string;
}[] = [
  { value: "system", label: "Hệ thống" },
  { value: "light", label: "Sáng" },
  { value: "dark", label: "Tối" },
];

function SectionHeader({ title }: { title: string }) {
  return (
    <ThemedText
      variant="label"
      tone="secondary"
      style={{ paddingHorizontal: spacing.xxs }}
    >
      {title}
    </ThemedText>
  );
}

function InfoRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        justifyContent: "space-between",
        alignItems: "center",
        gap: spacing.sm,
        paddingVertical: spacing.xs,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.borderSubtle,
      }}
    >
      <ThemedText variant="subhead" tone="secondary">
        {label}
      </ThemedText>
      <ThemedText
        selectable
        variant="subhead"
        style={{ fontWeight: "500", flexShrink: 1, textAlign: "right" }}
      >
        {value}
      </ThemedText>
    </View>
  );
}

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { colors, preference, setPreference } = useAppTheme();

  const [storageStatus, setStorageStatus] = useState<string>("Đang kiểm tra...");
  const [langPrefs, setLangPrefs] = useState<TranslationLanguagePreferences>({
    sourceLanguage: DEFAULT_TEXT_SOURCE_LANGUAGE,
    targetLanguage: DEFAULT_TEXT_TARGET_LANGUAGE,
  });

  useFocusEffect(
    useCallback(() => {
      let active = true;
      getTranslationLanguagePreferences().then((prefs) => {
        if (active) setLangPrefs(prefs);
      });
      return () => {
        active = false;
      };
    }, []),
  );

  async function handleResetLanguages() {
    Haptics.selectionAsync().catch(() => {});
    const defaults: TranslationLanguagePreferences = {
      sourceLanguage: DEFAULT_TEXT_SOURCE_LANGUAGE,
      targetLanguage: DEFAULT_TEXT_TARGET_LANGUAGE,
    };
    setLangPrefs(defaults);
    await saveTranslationLanguagePreferences(defaults);
  }

  const isExpoGo = Constants.executionEnvironment === "storeClient";
  const runtimeLabel = isExpoGo
    ? `Expo Go · SDK ${Constants.expoConfig?.sdkVersion ?? "58"}`
    : `${Constants.executionEnvironment} · SDK ${Constants.expoConfig?.sdkVersion ?? "58"}`;
  const deviceLabel = Device.isDevice
    ? Device.modelName ?? Platform.OS
    : `Simulator (${Platform.OS})`;
  const appVersion = Constants.expoConfig?.version ?? "1.0.0";
  const isDefaultLanguages =
    langPrefs.sourceLanguage === DEFAULT_TEXT_SOURCE_LANGUAGE &&
    langPrefs.targetLanguage === DEFAULT_TEXT_TARGET_LANGUAGE;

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
          padding: spacing.md,
          gap: spacing.md,
          paddingBottom: insets.bottom + spacing.xl,
        }}
      >
        {/* 1. Appearance */}
        <View style={{ gap: spacing.xs }}>
          <SectionHeader title="GIAO DIỆN" />
          <Card shadow="none">
            <View style={{ flexDirection: "row", gap: spacing.xs }}>
              {THEME_OPTIONS.map((option) => {
                const active = preference === option.value;
                return (
                  <Pressable
                    key={option.value}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setPreference(option.value);
                    }}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: 44,
                      borderRadius: radius.md,
                      borderCurve: "continuous",
                      borderWidth: 1,
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active
                        ? colors.primary
                        : pressed
                          ? colors.surfaceMuted
                          : colors.surfaceElevated,
                      alignItems: "center",
                      justifyContent: "center",
                      paddingHorizontal: spacing.xs,
                    })}
                  >
                    <ThemedText
                      variant="subhead"
                      tone={active ? "onPrimary" : "primary"}
                      style={{ fontWeight: active ? "700" : "500" }}
                    >
                      {option.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </View>

        {/* 2. Language */}
        <View style={{ gap: spacing.xs }}>
          <SectionHeader title="NGÔN NGỮ" />
          <Card shadow="none" style={{ gap: spacing.xs }}>
            <View
              style={{
                flexDirection: "row",
                justifyContent: "space-between",
                alignItems: "center",
                gap: spacing.sm,
              }}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText variant="subhead" style={{ fontWeight: "600" }}>
                  {getLanguageName(langPrefs.sourceLanguage)} →{" "}
                  {getLanguageName(langPrefs.targetLanguage)}
                </ThemedText>
                <ThemedText variant="caption" tone="muted">
                  Tự động đồng bộ với màn hình Dịch
                </ThemedText>
              </View>

              {!isDefaultLanguages ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => {
                    void handleResetLanguages();
                  }}
                  hitSlop={8}
                >
                  <ThemedText
                    variant="caption"
                    tone="accent"
                    style={{ fontWeight: "700" }}
                  >
                    Mặc định
                  </ThemedText>
                </Pressable>
              ) : null}
            </View>
          </Card>
        </View>

        {/* 3. Backend Connection */}
        <View style={{ gap: spacing.xs }}>
          <SectionHeader title="KẾT NỐI BACKEND" />
          <BackendConfigCard onStorageStatusLoaded={setStorageStatus} />
        </View>

        {/* 4. App Information */}
        <View style={{ gap: spacing.xs }}>
          <SectionHeader title="THÔNG TIN ỨNG DỤNG" />
          <Card shadow="none" padding="md" style={{ gap: 0 }}>
            <InfoRow label="Phiên bản" value={`Zingua ${appVersion}`} />
            <InfoRow label="Runtime" value={runtimeLabel} />
            <InfoRow label="Thiết bị" value={deviceLabel} />
            <InfoRow label="Lưu trữ cục bộ" value={storageStatus} />
            <InfoRow
              label="Nhập giọng nói"
              value="Dùng micro bàn phím"
              last
            />
          </Card>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
