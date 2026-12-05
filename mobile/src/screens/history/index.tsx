import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView } from "react-native";

import { StateView } from "@/components/ui/state-view";
import { ThemedText } from "@/components/ui/themed-text";
import { radius, spacing, useAppTheme } from "@/theme";

type HistoryFilter = "all" | "text" | "image" | "document";

const FILTERS: readonly { id: HistoryFilter; label: string }[] = [
  { id: "all", label: "Tất cả" },
  { id: "text", label: "Văn bản" },
  { id: "image", label: "Hình ảnh" },
  { id: "document", label: "Tài liệu" },
];

export default function HistoryScreen() {
  const router = useRouter();
  const { colors } = useAppTheme();
  const [selectedFilter, setSelectedFilter] = useState<HistoryFilter>("all");

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        padding: spacing.md,
        gap: spacing.md,
        paddingBottom: spacing.xl,
      }}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.xs }}
      >
        {FILTERS.map((filter) => {
          const active = selectedFilter === filter.id;
          return (
            <Pressable
              key={filter.id}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setSelectedFilter(filter.id);
              }}
              style={({ pressed }) => ({
                minHeight: 44,
                paddingHorizontal: spacing.md,
                borderRadius: radius.full,
                borderWidth: 1,
                borderColor: active ? colors.primary : colors.border,
                backgroundColor: active
                  ? colors.primary
                  : pressed
                    ? colors.surfaceMuted
                    : colors.surface,
                alignItems: "center",
                justifyContent: "center",
              })}
            >
              <ThemedText
                variant="subhead"
                tone={active ? "onPrimary" : "secondary"}
                style={{ fontWeight: active ? "700" : "500" }}
              >
                {filter.label}
              </ThemedText>
            </Pressable>
          );
        })}
      </ScrollView>

      <StateView
        kind="empty"
        iosIcon="clock.arrow.circlepath"
        androidIcon="history"
        title="Chưa hiển thị danh sách lịch sử"
        description="Các bản dịch văn bản mới đã lưu trên máy chủ và sẽ hiển thị đầy đủ tại đây trong bản cập nhật tiếp theo."
        actionLabel="Xem mẫu chi tiết"
        onAction={() => router.push("/history-detail")}
      />
    </ScrollView>
  );
}
