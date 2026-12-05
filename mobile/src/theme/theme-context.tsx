import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useColorScheme } from "react-native";

import { colorPalettes, type ThemeColors } from "./colors";
import { shadows } from "./shadows";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedColorScheme = "light" | "dark";

const THEME_STORAGE_KEY = "lingoai:theme_preference";

interface AppThemeContextValue {
  preference: ThemePreference;
  resolvedScheme: ResolvedColorScheme;
  isDark: boolean;
  colors: ThemeColors;
  shadows: (typeof shadows)[ResolvedColorScheme];
  setPreference: (next: ThemePreference) => void;
}

const AppThemeContext = createContext<AppThemeContextValue | null>(null);

function isThemePreference(value: string | null): value is ThemePreference {
  return value === "system" || value === "light" || value === "dark";
}

export function AppThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] = useState<ThemePreference>("system");

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then((saved) => {
        if (active && isThemePreference(saved)) {
          setPreferenceState(saved);
        }
      })
      .catch(() => {
        // Fallback safely to system theme if storage read fails
      });
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    AsyncStorage.setItem(THEME_STORAGE_KEY, next).catch(() => {
      // Non-fatal persistence failure
    });
  }, []);

  const resolvedScheme: ResolvedColorScheme =
    preference === "system"
      ? systemScheme === "dark"
        ? "dark"
        : "light"
      : preference;

  const value = useMemo<AppThemeContextValue>(() => {
    const isDark = resolvedScheme === "dark";
    return {
      preference,
      resolvedScheme,
      isDark,
      colors: colorPalettes[resolvedScheme],
      shadows: shadows[resolvedScheme],
      setPreference,
    };
  }, [preference, resolvedScheme, setPreference]);

  return (
    <AppThemeContext.Provider value={value}>
      {children}
    </AppThemeContext.Provider>
  );
}

export function useAppTheme(): AppThemeContextValue {
  const context = useContext(AppThemeContext);
  if (!context) {
    throw new Error("useAppTheme must be used within AppThemeProvider");
  }
  return context;
}
