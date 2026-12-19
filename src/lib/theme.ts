import { useSyncExternalStore } from "react";

export type ThemeMode = "system" | "light" | "dark" | "hc-light" | "hc-dark";

export const THEME_OPTIONS: { value: ThemeMode; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "hc-light", label: "High contrast light" },
  { value: "hc-dark", label: "High contrast dark" },
  { value: "system", label: "Follow device" },
];

const KEY = "db_theme";
const DEFAULT_MODE: ThemeMode = "light";
const listeners = new Set<() => void>();

function isMode(v: unknown): v is ThemeMode {
  return THEME_OPTIONS.some((o) => o.value === v);
}

export function getThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (isMode(v)) return v;
  } catch {
    /* storage blocked */
  }
  return DEFAULT_MODE;
}

function resolve(mode: ThemeMode): Exclude<ThemeMode, "system"> {
  if (mode !== "system") return mode;
  const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const more = window.matchMedia("(prefers-contrast: more)").matches;
  if (more) return dark ? "hc-dark" : "hc-light";
  return dark ? "dark" : "light";
}

const BAR_COLOR: Record<string, string> = {
  light: "#14b8a6",
  dark: "#0b1220",
  "hc-light": "#ffffff",
  "hc-dark": "#000000",
};

export function applyTheme(mode: ThemeMode) {
  const t = resolve(mode);
  const root = document.documentElement;
  root.setAttribute("data-theme", t);
  root.classList.toggle("dark", t === "dark" || t === "hc-dark");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", BAR_COLOR[t]);
}

export function setThemeMode(mode: ThemeMode) {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* storage blocked */
  }
  applyTheme(mode);
  listeners.forEach((l) => l());
}

export function initTheme() {
  applyTheme(getThemeMode());
  const reapply = () => {
    if (getThemeMode() === "system") applyTheme("system");
  };
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", reapply);
  window.matchMedia("(prefers-contrast: more)").addEventListener("change", reapply);
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      applyTheme(getThemeMode());
      listeners.forEach((l) => l());
    }
  });
  (window as any).__setTheme = setThemeMode;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function useTheme(): [ThemeMode, (m: ThemeMode) => void] {
  const mode = useSyncExternalStore(subscribe, getThemeMode, () => DEFAULT_MODE);
  return [mode, setThemeMode];
}
