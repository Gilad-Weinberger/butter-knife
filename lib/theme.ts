import { THEME_STORAGE_KEY } from "./theme-script";

export function applyTheme(theme: "light" | "dark" | "system") {
  localStorage.setItem(THEME_STORAGE_KEY, theme);
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}
