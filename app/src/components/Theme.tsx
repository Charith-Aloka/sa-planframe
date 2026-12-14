import { useEffect, useLayoutEffect, useSyncExternalStore } from "react";
import { useStore } from "../store/useStore";

// Light or dark, chosen in the top bar's View menu. System follows Windows. The choice is kept
// with the app's settings, and also under its own small key so index.html can apply it before the first paint, with
// no flash of the other theme.

export const THEME_KEY = "nex6one-planner/theme";
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const subscribe = (onChange: () => void) => {
  darkQuery.addEventListener("change", onChange);
  return () => darkQuery.removeEventListener("change", onChange);
};

/** The theme showing now: the one chosen, or Windows' when the choice is System. */
export function useTheme(): "light" | "dark" {
  const choice = useStore((s) => s.theme);
  const windowsDark = useSyncExternalStore(subscribe, () => darkQuery.matches);
  return choice === "system" ? (windowsDark ? "dark" : "light") : choice;
}

/** Puts the theme on the page (data-theme on <html>), where the styles read it. Renders nothing. */
export function ThemeSync() {
  const theme = useTheme();
  const choice = useStore((s) => s.theme);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, choice);
    } catch {
      // Storage can be off; the theme still applies once the app has loaded.
    }
  }, [choice]);
  return null;
}

