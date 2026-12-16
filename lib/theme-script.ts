/**
 * Runs before first paint (guides/preventing-flash-before-hydration.md) so the
 * page never flashes the wrong theme.
 */
export const THEME_STORAGE_KEY = "cfpp-theme";

export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_STORAGE_KEY}");if(t!=="light"&&t!=="dark"){t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme="light"}})();`;
