import { THEME_STORAGE_KEY } from "./theme-script";

export type Theme = "light" | "dark" | "system";

/** The choice on this page, for when the browser blocks storage. */
let current: Theme = "system";

/** This browser's choice. "system" when nothing is stored, like theme-script.ts. */
export function storedTheme(): Theme {
  try {
    const t = localStorage.getItem(THEME_STORAGE_KEY);
    return t === "light" || t === "dark" ? t : "system";
  } catch {
    return current;
  }
}

function paint(theme: Theme) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  current = theme;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage is blocked: the theme holds until the page closes.
  }
  paint(theme);
}

/** Follows the computer's light / dark switch while the choice is "system", and a choice made in another tab. */
export function watchTheme(): () => void {
  const computer = matchMedia("(prefers-color-scheme: dark)");
  const onComputer = () => {
    if (storedTheme() === "system") paint("system");
  };
  const onStorage = (e: StorageEvent) => {
    // A null key: the whole storage was cleared.
    if (e.key === THEME_STORAGE_KEY || e.key === null) paint(storedTheme());
  };
  computer.addEventListener("change", onComputer);
  window.addEventListener("storage", onStorage);
  return () => {
    computer.removeEventListener("change", onComputer);
    window.removeEventListener("storage", onStorage);
  };
}
