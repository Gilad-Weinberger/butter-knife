"use client";
import { ImagePlus, LoaderCircle, RotateCw, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useRef, useState } from "react";
import { IMAGES_MAX } from "@/shared/contracts/feedback";
import type { Pictures } from "./use-pictures";

/** Up to 3 pictures: choose, drop or (anywhere in the form) paste. */
export function ImagePicker({ form }: { form: Pictures }) {
  const t = useTranslations("feedback.pictures");
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const [over, setOver] = useState(false);
  const [full, setFull] = useState(false);
  const room = IMAGES_MAX - form.pictures.length;
  const add = (files: Iterable<File>) => setFull(form.add(files));
  const problem = form.pictures.find((p) => p.state !== "busy" && p.state !== "done")?.state;

  return (
    <div
      role="group"
      aria-labelledby={id}
      className="grid gap-1.5"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add(e.dataTransfer.files);
      }}
    >
      <p id={id} className="text-meta font-semibold text-muted">
        {t("label", { max: IMAGES_MAX })}
      </p>
      <div className={`flex flex-wrap gap-2 rounded-input ${over ? "outline-2 outline-offset-4 outline-accent outline-dashed" : ""}`}>
        {form.pictures.map((p, n) => (
          <div key={p.key} className="relative size-20">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview, not a file the optimizer can fetch */}
            <img src={p.url} alt={t("one", { n: n + 1 })} className={`size-full rounded-input bg-paper object-cover ${p.state === "done" ? "" : "opacity-40"}`} />
            {p.state === "busy" && (
              <span role="status" className="absolute inset-0 grid place-items-center">
                <LoaderCircle aria-hidden className="size-5 animate-spin" />
                <span className="sr-only">{t("uploading")}</span>
              </span>
            )}
            {(p.state === "failed" || p.state === "tooMany") && (
              <button type="button" onClick={() => form.retry(p)} aria-label={t("retry", { n: n + 1 })} title={t("retry", { n: n + 1 })} className="absolute inset-0 grid place-items-center rounded-input">
                <span className="grid size-8 place-items-center rounded-pill bg-surface text-overdue-ink shadow-sm">
                  <RotateCw aria-hidden className="size-4" />
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                form.remove(p);
                setFull(false);
              }}
              aria-label={t("remove", { n: n + 1 })}
              className="absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-pill bg-ink text-bg shadow-sm hover:opacity-90"
            >
              <X aria-hidden className="size-3.5" />
            </button>
          </div>
        ))}
        {room > 0 && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className={`grid place-items-center content-center gap-1 rounded-input border border-dashed border-line text-meta text-muted hover:bg-paper hover:text-ink ${form.pictures.length ? "size-20" : "h-20 w-full"}`}
          >
            <ImagePlus aria-hidden className="size-5" />
            {form.pictures.length ? <span className="sr-only">{t("add")}</span> : t("add")}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          add([...(e.target.files ?? [])]);
          e.target.value = ""; // so the same file can be picked again
        }}
      />
      {(problem || full) && (
        <p role="alert" className="text-meta text-overdue-ink">
          {t(problem ? `problem.${problem}` : "full", { max: IMAGES_MAX })}
        </p>
      )}
    </div>
  );
}
