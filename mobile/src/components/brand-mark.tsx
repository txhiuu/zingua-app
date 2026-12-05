import { View } from "react-native";

import { radius, spacing, useAppTheme } from "@/theme";

import { PlatformIcon } from "./ui/platform-icon";
import { ThemedText } from "./ui/themed-text";

export function BrandMark({ subtitle }: { subtitle?: string }) {
  const { colors } = useAppTheme();

  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: radius.md,
          borderCurve: "continuous",
          backgroundColor: colors.primary,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <PlatformIcon
          iosName="character.bubble.fill"
          androidName="translate"
          size={21}
          color={colors.onPrimary}
        />
      </View>

      <View style={{ flex: 1 }}>
        <ThemedText variant="heading">Zingua</ThemedText>
        {subtitle ? (
          <ThemedText variant="caption" tone="secondary">
            {subtitle}
          </ThemedText>
        ) : null}
      </View>
    </View>
  );
}
