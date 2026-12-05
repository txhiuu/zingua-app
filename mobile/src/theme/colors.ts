export interface ThemeColors {
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  primaryTextOnSoft: string;
  onPrimary: string;
  secondary: string;
  secondaryText: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderSubtle: string;
  success: string;
  successBg: string;
  successText: string;
  warning: string;
  warningBg: string;
  warningText: string;
  error: string;
  errorBg: string;
  errorText: string;
  disabledBg: string;
  disabledText: string;
  tabInactive: string;
}

export const lightColors: ThemeColors = {
  primary: "#7053DE",
  primaryPressed: "#5B3EC9",
  primarySoft: "#EFEAFF",
  primaryTextOnSoft: "#5235BC",
  onPrimary: "#FFFFFF",
  secondary: "#EBE6FA",
  secondaryText: "#4A339E",
  background: "#F8F9FC",
  surface: "#FFFFFF",
  surfaceElevated: "#F5F3FC",
  surfaceMuted: "#EFEFF5",
  textPrimary: "#1E1F2B",
  textSecondary: "#595D70",
  textMuted: "#6B6F82",
  border: "#E3E4EE",
  borderSubtle: "#ECECF4",
  success: "#15803D",
  successBg: "#ECFDF3",
  successText: "#166534",
  warning: "#B45309",
  warningBg: "#FFFBEB",
  warningText: "#92400E",
  error: "#B91C1C",
  errorBg: "#FEF2F2",
  errorText: "#991B1B",
  disabledBg: "#E6E7EF",
  disabledText: "#63677A",
  tabInactive: "#6B6F82",
};

export const darkColors: ThemeColors = {
  primary: "#6E50DC",
  primaryPressed: "#5C3FC8",
  primarySoft: "#272046",
  primaryTextOnSoft: "#C8BAFC",
  onPrimary: "#FFFFFF",
  secondary: "#24203C",
  secondaryText: "#D4C9FE",
  background: "#0E1017",
  surface: "#171923",
  surfaceElevated: "#202331",
  surfaceMuted: "#252838",
  textPrimary: "#F3F4F8",
  textSecondary: "#A6ABC0",
  textMuted: "#9297AD",
  border: "#2C3042",
  borderSubtle: "#232636",
  success: "#4ADE80",
  successBg: "#122B1E",
  successText: "#86EFAC",
  warning: "#FBBF24",
  warningBg: "#2C210F",
  warningText: "#FDE68A",
  error: "#F87171",
  errorBg: "#2E161B",
  errorText: "#FCA5A5",
  disabledBg: "#252838",
  disabledText: "#8B90A6",
  tabInactive: "#9297AD",
};

export const colorPalettes = {
  light: lightColors,
  dark: darkColors,
} as const;
