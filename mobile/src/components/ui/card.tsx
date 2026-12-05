import { type ReactNode } from "react";
import { type StyleProp, View, type ViewProps, type ViewStyle } from "react-native";

import { radius, spacing, useAppTheme, type ShadowLevel, type SpacingToken } from "@/theme";

export type CardVariant = "default" | "elevated" | "soft";

export interface CardProps extends Omit<ViewProps, "style"> {
  children: ReactNode;
  variant?: CardVariant;
  padding?: SpacingToken | "none";
  shadow?: ShadowLevel;
  style?: StyleProp<ViewStyle>;
}

export function Card({
  children,
  variant = "default",
  padding = "md",
  shadow = "card",
  style,
  ...props
}: CardProps) {
  const { colors, shadows } = useAppTheme();

  const surfaceByVariant: Record<CardVariant, string> = {
    default: colors.surface,
    elevated: colors.surfaceElevated,
    soft: colors.primarySoft,
  };

  const borderByVariant: Record<CardVariant, string> = {
    default: colors.border,
    elevated: colors.borderSubtle,
    soft: colors.borderSubtle,
  };

  const paddingValue = padding === "none" ? 0 : spacing[padding];
  const resolvedShadow = shadows[shadow];

  return (
    <View
      style={[
        {
          backgroundColor: surfaceByVariant[variant],
          borderColor: borderByVariant[variant],
          borderWidth: 1,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          padding: paddingValue,
          gap: spacing.sm,
          boxShadow: resolvedShadow === "none" ? undefined : resolvedShadow,
        },
        style,
      ]}
      {...props}
    >
      {children}
    </View>
  );
}
