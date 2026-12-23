import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";

/** Shown before connecting a service whose owner hasn't approved the connection; the terms explain it in full. */
export function ConnectNotice({ kind, className = "" }: { kind: "moodle" | "gradescope"; className?: string }) {
  const t = useTranslations("connectNotice");
  return (
    <p className={`flex items-start gap-2 rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink ${className}`}>
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        {t(kind)}{" "}
        <a href={`/terms#${kind}`} target="_blank" rel="noopener" className="font-semibold underline">
          {t("more")}
        </a>
      </span>
    </p>
  );
}
