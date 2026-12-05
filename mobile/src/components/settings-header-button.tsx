import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { Platform, Pressable } from "react-native";

import { radius, useAppTheme } from "@/theme";

import { PlatformIcon } from "./ui/platform-icon";

const buttonSize = Platform.select({ ios: 44, android: 48, default: 44 })!;

export function SettingsHeaderButton() {
  const router = useRouter();
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mở cài đặt"
      accessibilityHint="Mở màn hình cài đặt giao diện và kiểm tra kết nối Backend"
      hitSlop={8}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        router.push("/settings");
      }}
      style={({ pressed }) => ({
        width: buttonSize,
        height: buttonSize,
        borderRadius: radius.full,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? colors.surfaceMuted : "transparent",
        marginRight: 4,
      })}
    >
      <PlatformIcon
        iosName="gearshape"
        androidName="settings"
        size={22}
        color={colors.textPrimary}
      />
    </Pressable>
  );
}
