import { ActivityIndicator, type StyleProp, View, type ViewStyle } from "react-native";

import { radius, spacing, useAppTheme } from "@/theme";

import { Button } from "./button";
import {
  PlatformIcon,
  type MaterialIconName,
  type SFSymbolName,
} from "./platform-icon";
import { ThemedText } from "./themed-text";

export type StateViewKind = "loading" | "empty" | "error" | "success";

export interface StateViewProps {
  kind: StateViewKind;
  title: string;
  description?: string;
  iosIcon?: SFSymbolName;
  androidIcon?: MaterialIconName;
  actionLabel?: string;
  onAction?: () => void;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
}

const DEFAULT_ICONS: Record<
  Exclude<StateViewKind, "loading">,
  { ios: SFSymbolName; android: MaterialIconName }
> = {
  empty: { ios: "tray", android: "inbox" },
  error: { ios: "exclamationmark.triangle", android: "error-outline" },
  success: { ios: "checkmark.circle", android: "check-circle-outline" },
};

export function StateView({
  kind,
  title,
  description,
  iosIcon,
  androidIcon,
  actionLabel,
  onAction,
  compact = false,
  style,
}: StateViewProps) {
  const { colors, isDark } = useAppTheme();

  const toneByKind = (() => {
    switch (kind) {
      case "error":
        return {
          bg: colors.errorBg,
          iconBg: colors.surface,
          iconColor: colors.error,
          border: colors.errorBg,
        };
      case "success":
        return {
          bg: colors.successBg,
          iconBg: colors.surface,
          iconColor: colors.success,
          border: colors.successBg,
        };
      case "loading":
      case "empty":
      default:
        return {
          bg: colors.surface,
          iconBg: colors.primarySoft,
          iconColor: isDark ? colors.primaryTextOnSoft : colors.primary,
          border: colors.border,
        };
    }
  })();

  const resolvedIcons =
    kind === "loading" ? null : DEFAULT_ICONS[kind];

  return (
    <View
      accessibilityRole={kind === "error" ? "alert" : "summary"}
      style={[
        {
          backgroundColor: toneByKind.bg,
          borderColor: toneByKind.border,
          borderWidth: 1,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          padding: compact ? spacing.md : spacing.xl,
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.sm,
        },
        style,
      ]}
    >
      <View
        style={{
          width: compact ? 44 : 56,
          height: compact ? 44 : 56,
          borderRadius: radius.full,
          backgroundColor: toneByKind.iconBg,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {kind === "loading" ? (
          <ActivityIndicator size="small" color={toneByKind.iconColor} />
        ) : (
          <PlatformIcon
            iosName={iosIcon ?? resolvedIcons!.ios}
            androidName={androidIcon ?? resolvedIcons!.android}
            size={compact ? 22 : 26}
            color={toneByKind.iconColor}
          />
        )}
      </View>

      <View style={{ alignItems: "center", gap: spacing.xxs }}>
        <ThemedText
          variant="title"
          tone={kind === "error" ? "error" : kind === "success" ? "success" : "primary"}
          style={{ textAlign: "center" }}
        >
          {title}
        </ThemedText>

        {description ? (
          <ThemedText
            variant="subhead"
            tone="secondary"
            style={{ textAlign: "center", maxWidth: 320 }}
          >
            {description}
          </ThemedText>
        ) : null}
      </View>

      {actionLabel && onAction ? (
        <Button
          title={actionLabel}
          onPress={onAction}
          variant={kind === "error" ? "outline" : "secondary"}
          size="sm"
          style={{ marginTop: spacing.xxs }}
        />
      ) : null}
    </View>
  );
}
