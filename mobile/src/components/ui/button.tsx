import * as Haptics from "expo-haptics";
import { type ReactNode } from "react";
import {
  ActivityIndicator,
  Platform,
  Pressable,
  type StyleProp,
  View,
  type ViewStyle,
} from "react-native";

import { motion, radius, spacing, useAppTheme } from "@/theme";

import { ThemedText } from "./themed-text";

export type ButtonVariant = "primary" | "secondary" | "outline" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps {
  title: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  haptic?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  fullWidth?: boolean;
  style?: StyleProp<ViewStyle>;
}

const minTargetHeight = Platform.select({
  ios: 44,
  android: 48,
  default: 44,
})!;

export function Button({
  title,
  onPress,
  variant = "primary",
  size = "md",
  disabled = false,
  loading = false,
  haptic = true,
  leftIcon,
  rightIcon,
  accessibilityLabel,
  accessibilityHint,
  fullWidth = false,
  style,
}: ButtonProps) {
  const { colors, isDark } = useAppTheme();
  const isDisabled = disabled || loading;

  const palette: Record<
    ButtonVariant,
    { bg: string; pressedBg: string; fg: string; border: string }
  > = {
    primary: {
      bg: colors.primary,
      pressedBg: colors.primaryPressed,
      fg: colors.onPrimary,
      border: colors.primary,
    },
    secondary: {
      bg: colors.primarySoft,
      pressedBg: colors.secondary,
      fg: colors.primaryTextOnSoft,
      border: isDark ? colors.border : colors.secondary,
    },
    outline: {
      bg: colors.surface,
      pressedBg: colors.surfaceElevated,
      fg: colors.textPrimary,
      border: colors.border,
    },
    ghost: {
      bg: "transparent",
      pressedBg: colors.surfaceMuted,
      fg: isDark ? colors.primaryTextOnSoft : colors.primary,
      border: "transparent",
    },
  };

  const sizeStyles: Record<ButtonSize, ViewStyle> = {
    sm: {
      minHeight: minTargetHeight,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
    },
    md: {
      minHeight: Math.max(minTargetHeight, 48),
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
    },
    lg: {
      minHeight: 52,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.sm,
    },
  };

  const activePalette = palette[variant];
  const resolvedFg = isDisabled ? colors.disabledText : activePalette.fg;
  const resolvedBg = isDisabled
    ? variant === "ghost"
      ? "transparent"
      : colors.disabledBg
    : activePalette.bg;
  const resolvedBorder = isDisabled
    ? variant === "ghost"
      ? "transparent"
      : colors.borderSubtle
    : activePalette.border;

  function handlePress() {
    if (isDisabled || !onPress) return;
    if (haptic) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    onPress();
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      onPress={handlePress}
      pressRetentionOffset={12}
      style={({ pressed }) => [
        {
          backgroundColor:
            !isDisabled && pressed ? activePalette.pressedBg : resolvedBg,
          borderColor: resolvedBorder,
          borderWidth: variant === "ghost" ? 0 : 1,
          borderRadius: radius.md,
          borderCurve: "continuous",
          alignItems: "center",
          justifyContent: "center",
          alignSelf: fullWidth ? "stretch" : undefined,
          transform: [
            {
              scale:
                !isDisabled && pressed ? motion.pressFeedback.buttonScale : 1,
            },
          ],
          opacity: isDisabled
            ? motion.pressFeedback.disabledOpacity
            : pressed
              ? motion.pressFeedback.pressedOpacity
              : 1,
        },
        sizeStyles[size],
        style,
      ]}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.xs,
          flexWrap: "wrap",
        }}
      >
        {loading ? (
          <ActivityIndicator size="small" color={resolvedFg} />
        ) : (
          leftIcon
        )}
        <ThemedText
          variant={size === "sm" ? "subhead" : "button"}
          style={{
            color: resolvedFg,
            fontWeight: "600",
            textAlign: "center",
          }}
        >
          {title}
        </ThemedText>
        {!loading && rightIcon}
      </View>
    </Pressable>
  );
}
