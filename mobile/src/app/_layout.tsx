import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  DarkTheme,
  DefaultTheme,
  Stack,
  ThemeProvider,
  useRouter,
} from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useMemo } from "react";
import { Platform, Pressable } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { PlatformIcon } from "@/components/ui/platform-icon";
import { AppThemeProvider, radius, useAppTheme } from "@/theme";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 60_000,
      gcTime: 5 * 60_000,
    },
    mutations: {
      retry: 0,
    },
  },
});

const closeButtonSize = Platform.select({ ios: 44, android: 48, default: 44 })!;

function ModalCloseButton() {
  const router = useRouter();
  const { colors } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Đóng"
      hitSlop={8}
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        if (router.canGoBack()) {
          router.back();
        } else {
          router.replace("/");
        }
      }}
      style={({ pressed }) => ({
        width: closeButtonSize,
        height: closeButtonSize,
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
  );
}

function RootNavigator() {
  const { colors, isDark } = useAppTheme();

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: isDark ? colors.primaryTextOnSoft : colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.textPrimary,
        border: colors.border,
        notification: colors.primary,
      },
    };
  }, [colors, isDark]);

  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: colors.surface,
          },
          headerTintColor: colors.textPrimary,
          headerShadowVisible: false,
          contentStyle: {
            backgroundColor: colors.background,
          },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="settings"
          options={{
            presentation: "modal",
            title: "Cài đặt",
            headerRight: () => <ModalCloseButton />,
          }}
        />
        <Stack.Screen
          name="explanation"
          options={{
            presentation: "modal",
            title: "AI giải thích",
            headerRight: () => <ModalCloseButton />,
          }}
        />
        <Stack.Screen
          name="history-detail"
          options={{
            presentation: "modal",
            title: "Chi tiết bản dịch",
            headerRight: () => <ModalCloseButton />,
          }}
        />
      </Stack>
    </ThemeProvider>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AppThemeProvider>
          <RootNavigator />
        </AppThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
