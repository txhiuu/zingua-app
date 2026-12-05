import * as Haptics from "expo-haptics";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import {
  SOURCE_LANGUAGES,
  TARGET_LANGUAGES,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";
import { radius, spacing, useAppTheme } from "@/theme";

export interface LanguagePickerModalProps {
  visible: boolean;
  mode: "source" | "target";
  selectedSource: SourceLanguageCode;
  selectedTarget: TargetLanguageCode;
  onSelectSource: (code: SourceLanguageCode) => void;
  onSelectTarget: (code: TargetLanguageCode) => void;
  onClose: () => void;
}

export function LanguagePickerModal({
  visible,
  mode,
  selectedSource,
  selectedTarget,
  onSelectSource,
  onSelectTarget,
  onClose,
}: LanguagePickerModalProps) {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useAppTheme();

  const options = mode === "source" ? SOURCE_LANGUAGES : TARGET_LANGUAGES;
  const activeCode = mode === "source" ? selectedSource : selectedTarget;
  const oppositeCode = mode === "source" ? selectedTarget : selectedSource;
  const accentColor = isDark ? colors.primaryTextOnSoft : colors.primary;

  function handleChoose(code: SourceLanguageCode) {
    Haptics.selectionAsync().catch(() => {});
    if (mode === "source") {
      onSelectSource(code);
    } else if (code !== "auto") {
      onSelectTarget(code);
    }
    onClose();
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          paddingTop: process.env.EXPO_OS === "ios" ? spacing.md : insets.top + spacing.sm,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: spacing.md,
            paddingBottom: spacing.sm,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.background,
          }}
        >
          <ThemedText variant="title">
            {mode === "source" ? "Chọn ngôn ngữ nguồn" : "Chọn ngôn ngữ đích"}
          </ThemedText>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Đóng chọn ngôn ngữ"
            onPress={onClose}
            hitSlop={8}
            style={({ pressed }) => ({
              minWidth: 44,
              minHeight: 44,
              borderRadius: radius.full,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: pressed ? colors.surfaceMuted : "transparent",
            })}
          >
            <PlatformIcon
              iosName="xmark"
              androidName="close"
              size={20}
              color={colors.textPrimary}
            />
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={{
            padding: spacing.md,
            gap: spacing.xs,
            paddingBottom: insets.bottom + spacing.xl,
          }}
        >
          {options.map((option) => {
            const isSelected = option.code === activeCode;
            const willSwap =
              option.code !== "auto" && option.code === oppositeCode;

            return (
              <Pressable
                key={option.code}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                onPress={() => handleChoose(option.code)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: spacing.sm,
                  minHeight: 56,
                  paddingHorizontal: spacing.md,
                  paddingVertical: spacing.sm,
                  borderRadius: radius.md,
                  borderCurve: "continuous",
                  borderWidth: 1,
                  borderColor: isSelected ? colors.primary : colors.border,
                  backgroundColor: isSelected
                    ? colors.primarySoft
                    : pressed
                      ? colors.surfaceElevated
                      : colors.surface,
                })}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <ThemedText
                    variant="body"
                    tone={isSelected ? "accent" : "primary"}
                    style={{ fontWeight: isSelected ? "700" : "500" }}
                  >
                    {option.name}
                  </ThemedText>
                  <ThemedText variant="caption" tone="secondary">
                    {option.nativeName}
                    {willSwap
                      ? mode === "source"
                        ? " · Đang là ngôn ngữ đích (chạm để hoán đổi)"
                        : " · Đang là ngôn ngữ nguồn (chạm để hoán đổi)"
                      : ""}
                  </ThemedText>
                </View>

                {isSelected ? (
                  <PlatformIcon
                    iosName="checkmark.circle.fill"
                    androidName="check-circle"
                    size={20}
                    color={accentColor}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </Modal>
  );
}
