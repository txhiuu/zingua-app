import { useRouter } from "expo-router";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { PlatformIcon } from "@/components/ui/platform-icon";
import { ThemedText } from "@/components/ui/themed-text";
import { spacing, useAppTheme } from "@/theme";

export default function HistoryDetailModalScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useAppTheme();

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing.md,
        gap: spacing.md,
        paddingBottom: insets.bottom + spacing.xl,
      }}
    >
      <Card shadow="none">
        <ThemedText variant="label" tone="muted">
          VĂN BẢN GỐC
        </ThemedText>
        <ThemedText variant="body" tone="secondary">
          Nội dung bản gốc của mục lịch sử được chọn.
        </ThemedText>
      </Card>

      <Card shadow="none">
        <ThemedText variant="label" tone="muted">
          BẢN DỊCH
        </ThemedText>
        <ThemedText variant="body" tone="secondary">
          Nội dung bản dịch và công cụ chỉnh sửa sẽ hiển thị tại đây.
        </ThemedText>

        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: spacing.xs,
            paddingTop: spacing.xs,
            borderTopWidth: 1,
            borderTopColor: colors.borderSubtle,
          }}
        >
          <Button
            title="Chỉnh sửa"
            variant="outline"
            size="sm"
            disabled
            leftIcon={
              <PlatformIcon
                iosName="pencil"
                androidName="edit"
                size={16}
                color={colors.disabledText}
              />
            }
          />
          <Button
            title="Khôi phục"
            variant="outline"
            size="sm"
            disabled
            leftIcon={
              <PlatformIcon
                iosName="arrow.counterclockwise"
                androidName="restore"
                size={16}
                color={colors.disabledText}
              />
            }
          />
          <Button
            title="Giải thích"
            variant="secondary"
            size="sm"
            onPress={() => router.push("/explanation")}
            leftIcon={
              <PlatformIcon
                iosName="sparkles"
                androidName="auto-awesome"
                size={16}
                color={colors.primaryTextOnSoft}
              />
            }
            style={{ flexGrow: 1 }}
          />
        </View>
      </Card>
    </ScrollView>
  );
}
