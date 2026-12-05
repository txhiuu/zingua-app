export const shadows = {
  light: {
    none: "none",
    card: "0 1px 3px rgba(24, 25, 42, 0.05)",
    raised: "0 4px 12px rgba(24, 25, 42, 0.08)",
    modal: "0 10px 28px rgba(24, 25, 42, 0.14)",
  },
  dark: {
    none: "none",
    card: "0 1px 3px rgba(0, 0, 0, 0.28)",
    raised: "0 4px 14px rgba(0, 0, 0, 0.36)",
    modal: "0 10px 28px rgba(0, 0, 0, 0.50)",
  },
} as const;

export type ShadowLevel = keyof typeof shadows.light;
