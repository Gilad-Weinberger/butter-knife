"use client";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { imageUrl } from "@/lib/api-client/feedback-queries";

/** On a card in the list: the first picture, small, and how many more there are. */
export function PicturePreview({ images }: { images: readonly string[] }) {
  const t = useTranslations("feedback.pictures");
  const [first] = images;
  if (!first) return null;
  return (
    <span className="relative mt-3 block w-fit">
      <Picture id={first} alt={t("count", { count: images.length })} className="h-20 w-28 object-cover" />
      {images.length > 1 && (
        <span aria-hidden dir="ltr" className="absolute end-1 bottom-1 rounded-pill bg-ink px-2 py-0.5 text-meta font-semibold text-bg">
          +{images.length - 1}
        </span>
      )}
    </span>
  );
}

/** Every picture. Pressing one shows it as large as the window allows. */
export function Gallery({ images, large = false }: { images: readonly string[]; large?: boolean }) {
  const t = useTranslations("feedback.pictures");
  const tc = useTranslations("common");
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  if (images.length === 0) return null;
  const shown = open === null ? undefined : images[open];
  return (
    <>
      <ul className={`mt-3 flex gap-2 ${large ? "flex-col" : "flex-wrap"}`}>
        {images.map((id, n) => (
          <li key={id}>
            <button
              type="button"
              aria-haspopup="dialog"
              title={t("enlarge")}
              onClick={() => {
                setOpen(n);
                dialog.current?.showModal();
              }}
              className="block max-w-full cursor-zoom-in rounded-input"
            >
              <Picture id={id} alt={t("one", { n: n + 1 })} className={large ? "max-h-80 max-w-full object-contain" : "h-20 w-28 object-cover"} />
            </button>
          </li>
        ))}
      </ul>
      <dialog ref={dialog} aria-label={open === null ? undefined : t("one", { n: open + 1 })} onClose={() => setOpen(null)} onClick={() => dialog.current?.close()} className="m-auto max-h-none max-w-none bg-transparent p-0 backdrop:bg-black/80">
        {shown && (
          <>
            <Picture id={shown} alt={t("one", { n: open! + 1 })} className="max-h-[92dvh] max-w-[94vw] cursor-zoom-out object-contain" />
            <button type="button" aria-label={tc("close")} onClick={() => dialog.current?.close()} className="absolute end-2 top-2 grid size-9 place-items-center rounded-pill bg-ink text-bg">
              <X aria-hidden className="size-5" />
            </button>
          </>
        )}
      </dialog>
    </>
  );
}

function Picture({ id, alt, className }: { id: string; alt: string; className: string }) {
  // Needs the student's session, which the image optimizer doesn't have. Already small.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={imageUrl(id)} alt={alt} loading="lazy" decoding="async" className={`rounded-input bg-paper ${className}`} />;
}
