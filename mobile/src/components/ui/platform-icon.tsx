import MaterialIcons from "@expo/vector-icons/MaterialIcons";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { type ComponentProps } from "react";
import { type StyleProp, type ViewStyle } from "react-native";

import { useAppTheme } from "@/theme";

export type MaterialIconName = ComponentProps<typeof MaterialIcons>["name"];
export type SFSymbolName = SymbolViewProps["name"];

export interface PlatformIconProps {
  iosName: SFSymbolName;
  androidName: MaterialIconName;
  size?: number;
  color?: string;
  weight?: SymbolViewProps["weight"];
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

export function PlatformIcon({
  iosName,
  androidName,
  size = 20,
  color,
  weight = "regular",
  accessibilityLabel,
  style,
}: PlatformIconProps) {
  const { colors } = useAppTheme();
  const resolvedColor = color ?? colors.textPrimary;
  const decorative = !accessibilityLabel;

  if (process.env.EXPO_OS === "ios") {
    return (
      <SymbolView
        name={iosName}
        tintColor={resolvedColor}
        weight={weight}
        resizeMode="scaleAspectFit"
        accessibilityLabel={accessibilityLabel}
        accessibilityElementsHidden={decorative}
        importantForAccessibility={decorative ? "no" : "yes"}
        style={[{ width: size, height: size }, style]}
      />
    );
  }

  return (
    <MaterialIcons
      name={androidName}
      size={size}
      color={resolvedColor}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={decorative}
      importantForAccessibility={decorative ? "no" : "yes"}
    />
  );
}
