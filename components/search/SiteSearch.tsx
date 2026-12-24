"use client";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useCallback, useEffect } from "react";
import { useUi } from "@/lib/stores/ui";

const SearchDialog = dynamic(() => import("./SearchDialog"), { ssr: false });

/** Not while setting up: there is nothing to find yet. */
const useSearchable = () => !/^(\/(he|en))?\/app\/onboarding(\/|$)/.test(usePathname());

export function SearchButton() {
  const t = useTranslations("search");
  const setOpen = useUi((s) => s.setSearchOpen);
  if (!useSearchable()) return null;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-keyshortcuts="Control+K Meta+K"
      title={`${t("title")} (Ctrl+K)`}
      className="inline-flex h-9 items-center gap-2 rounded-input px-2 text-body font-medium text-muted outline-none hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring)"
    >
      <Search aria-hidden className="size-5" />
      <span className="max-[430px]:sr-only">{t("button")}</span>
      <kbd dir="ltr" aria-hidden className="hidden rounded-[6px] bg-paper px-1.5 py-0.5 font-mono text-meta text-muted lg:inline">
        Ctrl K
      </kbd>
    </button>
  );
}

/** The search popup and its shortcut, on every signed-in page. */
export function SiteSearch() {
  const open = useUi((s) => s.searchOpen);
  const setOpen = useUi((s) => s.setSearchOpen);
  const searchable = useSearchable();
  const close = useCallback(() => setOpen(false), [setOpen]);
  useEffect(() => {
    if (!searchable) return;
    const onKey = (e: KeyboardEvent) => {
      // By the key's place: on a Hebrew keyboard the same key types ל.
      if (e.code !== "KeyK" || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const ui = useUi.getState();
      // A native dialog would cover it, and files on their way to Moodle must not be left.
      if (ui.peekLocked || document.querySelector("dialog[open]")) return;
      setOpen(!ui.searchOpen);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      setOpen(false);
    };
  }, [searchable, setOpen]);
  return open && searchable ? <SearchDialog onClose={close} /> : null;
}
