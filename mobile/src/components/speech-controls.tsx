import { View } from "react-native";

import { Button } from "@/components/ui/button";
import { PlatformIcon } from "@/components/ui/platform-icon";
import type { TtsStatus } from "@/hooks/use-text-to-speech";
import { spacing, useAppTheme } from "@/theme";

export interface SpeechControlsProps {
  status: TtsStatus;
  isPreparing: boolean;
  isSpeaking: boolean;
  canSpeak: boolean;
  disabled?: boolean;
  locale: string;
  onSpeak: () => void;
  onStop: () => void;
  onRestart: () => void;
}

export function SpeechControls({
  isPreparing,
  isSpeaking,
  canSpeak,
  disabled = false,
  locale,
  onSpeak,
  onStop,
  onRestart,
}: SpeechControlsProps) {
  const { colors } = useAppTheme();
  const controlsDisabled = disabled || !canSpeak;

  if (isPreparing) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
        <Button
          title="Đang phát..."
          variant="outline"
          size="sm"
          loading
          onPress={onStop}
          accessibilityLabel={`Đang chuẩn bị đọc (${locale}), chạm để hủy`}
        />
      </View>
    );
  }

  if (isSpeaking) {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.xs }}>
        <Button
          title="Dừng"
          variant="secondary"
          size="sm"
          onPress={onStop}
          accessibilityLabel={`Dừng đọc bản dịch (${locale})`}
          leftIcon={
            <PlatformIcon
              iosName="stop.fill"
              androidName="stop"
              size={16}
              color={colors.primaryTextOnSoft}
            />
          }
        />
        <Button
          title="Đọc lại"
          variant="outline"
          size="sm"
          onPress={onRestart}
          accessibilityLabel={`Đọc lại bản dịch (${locale})`}
          leftIcon={
            <PlatformIcon
              iosName="arrow.clockwise"
              androidName="replay"
              size={16}
              color={colors.textPrimary}
            />
          }
        />
      </View>
    );
  }

  return (
    <Button
      title="Nghe"
      variant="outline"
      size="sm"
      disabled={controlsDisabled}
      onPress={onSpeak}
      accessibilityLabel={`Nghe bản dịch (${locale})`}
      leftIcon={
        <PlatformIcon
          iosName="speaker.wave.2.fill"
          androidName="volume-up"
          size={16}
          color={controlsDisabled ? colors.disabledText : colors.textPrimary}
        />
      }
    />
  );
}
