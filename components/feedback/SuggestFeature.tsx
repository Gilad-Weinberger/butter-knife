"use client";
import { Lightbulb } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useCreateRequest } from "@/lib/api-client/feedback-queries";
import { toast } from "@/lib/stores/toast";
import { BODY_MAX, TITLE_MAX, TITLE_MIN } from "@/shared/contracts/feedback";
import { FeedbackDialog, useSendOnce } from "./FeedbackDialog";
import { ImagePicker } from "./ImagePicker";
import { ReportBug } from "./ReportBug";
import { FIELD, useErrorText } from "./parts";
import { usePictures } from "./use-pictures";

/** The two ways to write to us, one under the other. */
export function SuggestFeature() {
  const t = useTranslations("feedback");
  return (
    <section aria-label={t("write")} className="rounded-card bg-surface p-5 shadow-sm">
      <p className="text-muted">{t("suggestIntro")}</p>
      <div className="mt-4 grid gap-2">
        <Suggest />
        <ReportBug />
      </div>
    </section>
  );
}

function Suggest() {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [short, setShort] = useState(false);
  const pictures = usePictures();
  const create = useCreateRequest();
  const once = useSendOnce();

  const submit = () => {
    if (title.trim().length < TITLE_MIN) {
      setShort(true);
      document.getElementById("suggest-title")?.focus();
      return;
    }
    const values = { title: title.trim(), body: body.trim(), images: pictures.ids };
    const key = once.start(values);
    if (!key) return;
    create.mutate(
      { body: values, key },
      {
        onSuccess: () => {
          once.sent();
          setTitle("");
          setBody("");
          pictures.clear();
          dialog.current?.close();
          toast(t("sent"));
        },
        onSettled: once.settled,
      },
    );
  };

  return (
    <FeedbackDialog ref={dialog} title={t("suggest")} icon={Lightbulb} pictures={pictures} note={t("privacy")} error={create.isError ? errorText(create.error) : null} busy={create.isPending} onSubmit={submit}>
      <div className="grid gap-1.5">
        <label htmlFor="suggest-title" className="text-meta font-semibold text-muted">
          {t("titleLabel")}
        </label>
        <input
          id="suggest-title"
          dir="auto"
          autoFocus
          value={title}
          maxLength={TITLE_MAX}
          aria-invalid={short}
          aria-describedby={short ? "suggest-title-error" : undefined}
          onChange={(e) => {
            setTitle(e.target.value);
            setShort(false);
          }}
          className={FIELD}
        />
        {short && (
          <p id="suggest-title-error" role="alert" className="text-meta text-overdue-ink">
            {t("titleShort", { min: TITLE_MIN })}
          </p>
        )}
      </div>
      <LongText id="suggest-body" label={t("bodyLabel")} value={body} onChange={setBody} />
      <ImagePicker form={pictures} />
    </FeedbackDialog>
  );
}

export function LongText({ id, label, value, onChange, error = null, autoFocus = false }: { id: string; label: string; value: string; onChange: (v: string) => void; error?: string | null; autoFocus?: boolean }) {
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-meta font-semibold text-muted">
        {label}
      </label>
      <textarea
        id={id}
        dir="auto"
        rows={4}
        autoFocus={autoFocus}
        value={value}
        maxLength={BODY_MAX}
        aria-invalid={error !== null}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(e) => onChange(e.target.value)}
        className={`${FIELD} resize-y`}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-meta text-overdue-ink">
          {error}
        </p>
      )}
      {value.length > BODY_MAX - 200 && (
        <p className="tabular text-meta text-muted" dir="ltr">
          {value.length} / {BODY_MAX}
        </p>
      )}
    </div>
  );
}
