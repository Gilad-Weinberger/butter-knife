"use client";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LogOut, Settings } from "lucide-react";
import type { Me } from "@/shared/contracts/me";
import { api } from "@/lib/api-client/fetcher";
import { usePatchMe } from "@/lib/api-client/queries";
import { applyTheme } from "@/lib/theme";
import Link from "next/link";
import { useEffect, useRef } from "react";

function Avatar({ me, size }: { me: Me; size: "sm" | "md" }) {
  const cls = size === "sm" ? "size-7 text-meta" : "size-9 text-body";
  if (me.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- small avatar from Google, CSP allows the host
    return <img src={me.avatarUrl} alt="" className={`${cls} rounded-full`} referrerPolicy="no-referrer" />;
  }
  return (
    <span className={`${cls} grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-accent-fg`}>
      {me.displayName.slice(0, 1)}
    </span>
  );
}

/** A segmented control: one track, the selected option raised on it. */
function Segmented<T extends string>({ label, value, options, onSelect }: { label: string; value: T; options: readonly { id: T; label: string }[]; onSelect: (v: T) => void }) {
  return (
    <div className="px-3 py-2">
      <p className="pb-1.5 text-meta font-medium text-subtle">{label}</p>
      <div role="group" aria-label={label} className="flex gap-0.5 rounded-input bg-paper p-0.5">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onSelect(o.id)}
            className="flex-1 truncate rounded-[6px] px-2 py-1 text-meta text-muted transition-colors hover:text-ink aria-pressed:bg-surface aria-pressed:font-semibold aria-pressed:text-ink aria-pressed:shadow-sm"
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function UserMenu({ me }: { me: Me | null }) {
  const t = useTranslations("shell");
  const router = useRouter();
  const qc = useQueryClient();
  const patch = usePatchMe();
  const menu = useRef<HTMLDetailsElement>(null);

  // <details> stays open until its summary is clicked again: also close it on a click outside or Escape.
  useEffect(() => {
    const close = () => menu.current?.removeAttribute("open");
    const onPointerDown = (e: PointerEvent) => {
      if (menu.current?.open && !menu.current.contains(e.target as Node)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current?.open) {
        close();
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  if (!me) return <span className="size-9 rounded-full bg-paper" aria-hidden />;

  const item = "flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-start text-body text-ink hover:bg-paper";

  return (
    <details ref={menu} className="group relative">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-input border border-line bg-surface py-1 ps-1 pe-2 hover:bg-paper">
        <Avatar me={me} size="sm" />
        <span className="sr-only max-w-40 truncate text-body font-medium sm:not-sr-only">{me.displayName}</span>
        <ChevronDown aria-hidden className="size-4 text-subtle transition-transform group-open:rotate-180" />
      </summary>
      <div className="absolute start-0 z-20 mt-2 w-64 overflow-hidden rounded-tile border border-line bg-surface shadow-md">
        <div className="flex items-center gap-3 border-b border-line px-3 py-3">
          <Avatar me={me} size="md" />
          <div className="min-w-0">
            <p className="truncate text-body font-semibold">{me.displayName}</p>
            {me.email && <p className="truncate text-meta text-subtle" dir="ltr">{me.email}</p>}
          </div>
        </div>
        <div className="border-b border-line py-1">
          <Segmented
            label={t("language")}
            value={me.locale}
            options={[
              { id: "he", label: "עברית" },
              { id: "en", label: "English" },
            ]}
            onSelect={async (l) => {
              await patch.mutateAsync({ locale: l });
              // The locale lives in a cookie read by proxy.ts: re-render everything in the new language.
              window.location.reload();
            }}
          />
          <Segmented
            label={t("appearance")}
            value={me.theme}
            options={(["light", "dark", "system"] as const).map((th) => ({ id: th, label: t(`theme.${th}`) }))}
            onSelect={(th) => {
              applyTheme(th);
              patch.mutate({ theme: th });
            }}
          />
        </div>
        <div className="p-1">
          {/* Client navigation keeps the header mounted, so close the menu by hand. */}
          <Link href="/app/settings" className={item} onClick={() => menu.current?.removeAttribute("open")}>
            <Settings aria-hidden className="size-4 text-muted" />
            {t("settings")}
          </Link>
          <button
            type="button"
            className={item}
            onClick={async () => {
              await api("/api/auth/logout", null, { method: "POST" });
              qc.clear();
              router.replace("/");
            }}
          >
            <LogOut aria-hidden className="rtl-flip size-4 text-muted" />
            {t("logout")}
          </button>
        </div>
      </div>
    </details>
  );
}
