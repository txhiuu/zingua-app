import * as Haptics from "expo-haptics";
import { Tabs } from "expo-router";

import { SettingsHeaderButton } from "@/components/settings-header-button";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { useAppTheme } from "@/theme";

export default function TabsLayout() {
  const { colors, isDark } = useAppTheme();
  const activeTint = isDark ? colors.primaryTextOnSoft : colors.primary;

  return (
    <Tabs
      screenOptions={{
        headerStyle: {
          backgroundColor: colors.surface,
        },
        headerTitleStyle: {
          color: colors.textPrimary,
          fontWeight: "700",
        },
        headerShadowVisible: false,
        headerRight: () => <SettingsHeaderButton />,
        tabBarActiveTintColor: activeTint,
        tabBarInactiveTintColor: colors.tabInactive,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
        },
        sceneStyle: {
          backgroundColor: colors.background,
        },
      }}
      screenListeners={{
        tabPress: () => {
          Haptics.selectionAsync().catch(() => {});
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Dịch",
          headerTitle: "Zingua",
          tabBarIcon: ({ color, focused }) => (
            <PlatformIcon
              iosName={focused ? "character.bubble.fill" : "character.bubble"}
              androidName="translate"
              size={22}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? activeTint
                    : colors.tabInactive
              }
            />
          ),
        }}
      />
      <Tabs.Screen
        name="image"
        options={{
          title: "Hình ảnh",
          headerTitle: "Dịch hình ảnh",
          tabBarIcon: ({ color, focused }) => (
            <PlatformIcon
              iosName={focused ? "photo.fill" : "photo"}
              androidName="image"
              size={22}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? activeTint
                    : colors.tabInactive
              }
            />
          ),
        }}
      />
      <Tabs.Screen
        name="document"
        options={{
          title: "Tài liệu",
          headerTitle: "Dịch tài liệu",
          tabBarIcon: ({ color, focused }) => (
            <PlatformIcon
              iosName={focused ? "doc.text.fill" : "doc.text"}
              androidName="description"
              size={22}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? activeTint
                    : colors.tabInactive
              }
            />
          ),
        }}
      />
      <Tabs.Screen
        name="history"
        options={{
          title: "Lịch sử",
          headerTitle: "Lịch sử dịch",
          tabBarIcon: ({ color, focused }) => (
            <PlatformIcon
              iosName={focused ? "clock.fill" : "clock"}
              androidName="history"
              size={22}
              color={
                typeof color === "string"
                  ? color
                  : focused
                    ? activeTint
                    : colors.tabInactive
              }
            />
          ),
        }}
      />
    </Tabs>
  );
}
