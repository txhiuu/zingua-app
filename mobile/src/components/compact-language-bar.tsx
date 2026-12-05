import * as Haptics from "expo-haptics";
import { Pressable, View } from "react-native";

import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import {
  getLanguageOption,
  type SourceLanguageCode,
  type TargetLanguageCode,
} from "@/constants/languages";
import { radius, spacing, useAppTheme } from "@/theme";

export interface CompactLanguageBarProps {
  sourceLanguage: SourceLanguageCode;
  targetLanguage: TargetLanguageCode;
  detectedSourceCode?: TargetLanguageCode | null;
  disabled?: boolean;
  onPressSource: () => void;
  onPressTarget: () => void;
  onSwap: () => void;
}

export function CompactLanguageBar({
  sourceLanguage,
  targetLanguage,
  detectedSourceCode,
  disabled = false,
  onPressSource,
  onPressTarget,
  onSwap,
}: CompactLanguageBarProps) {
  const { colors, isDark } = useAppTheme();
  const accentColor = isDark ? colors.primaryTextOnSoft : colors.primary;

  const sourceOption = getLanguageOption(sourceLanguage);
  const targetOption = getLanguageOption(targetLanguage);
  const isSwapDisabled = disabled || sourceLanguage === "auto";

  const sourceLabel =
    sourceLanguage === "auto" && detectedSourceCode
      ? `Tự động (${getLanguageOption(detectedSourceCode).name})`
      : sourceOption.name;

  return (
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
        disabled={disabled}
        onPress={onPressSource}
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
          opacity: disabled ? 0.6 : 1,
        })}
      >
        <ThemedText
          variant="subhead"
          numberOfLines={1}
          style={{ fontWeight: "600", textAlign: "center" }}
        >
          {sourceLabel}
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
          sourceLanguage === "auto"
            ? "Chọn ngôn ngữ nguồn cụ thể để hoán đổi"
            : undefined
        }
        disabled={isSwapDisabled}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onSwap();
        }}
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
        disabled={disabled}
        onPress={onPressTarget}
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
          opacity: disabled ? 0.6 : 1,
        })}
      >
        <ThemedText
          variant="subhead"
          numberOfLines={1}
          tone="accent"
          style={{ fontWeight: "700", textAlign: "center" }}
        >
          {targetOption.name}
        </ThemedText>
        <PlatformIcon
          iosName="chevron.down"
          androidName="keyboard-arrow-down"
          size={16}
          color={accentColor}
        />
      </Pressable>
    </View>
  );
}
