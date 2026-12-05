import { Text, type TextProps } from "react-native";

import { typography, useAppTheme, type TypographyVariant } from "@/theme";

export type TextTone =
  | "primary"
  | "secondary"
  | "muted"
  | "accent"
  | "onPrimary"
  | "success"
  | "warning"
  | "error";

export interface ThemedTextProps extends TextProps {
  variant?: TypographyVariant;
  tone?: TextTone;
  tabularNums?: boolean;
}

export function ThemedText({
  variant = "body",
  tone = "primary",
  tabularNums = false,
  style,
  ...props
}: ThemedTextProps) {
  const { colors, isDark } = useAppTheme();

  const colorMap: Record<TextTone, string> = {
    primary: colors.textPrimary,
    secondary: colors.textSecondary,
    muted: colors.textMuted,
    accent: isDark ? colors.primaryTextOnSoft : colors.primary,
    onPrimary: colors.onPrimary,
    success: colors.successText,
    warning: colors.warningText,
    error: colors.errorText,
  };

  return (
    <Text
      style={[
        typography[variant],
        { color: colorMap[tone] },
        tabularNums && { fontVariant: ["tabular-nums"] },
        style,
      ]}
      {...props}
    />
  );
}
