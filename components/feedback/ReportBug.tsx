"use client";
import { Bug } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { useCreateBug } from "@/lib/api-client/feedback-queries";
import { pageBeforeFeedback } from "@/lib/last-page";
import { toast } from "@/lib/stores/toast";
import { BUG_MIN } from "@/shared/contracts/feedback";
import { FeedbackDialog, useSendOnce } from "./FeedbackDialog";
import { ImagePicker } from "./ImagePicker";
import { LongText } from "./SuggestFeature";
import { useErrorText } from "./parts";
import { usePictures } from "./use-pictures";

/** Goes to admins only. The page the student came from and their browser are attached, and the form says so. */
export function ReportBug() {
  const t = useTranslations("feedback");
  const errorText = useErrorText();
  const dialog = useRef<HTMLDialogElement>(null);
  const [body, setBody] = useState("");
  const [short, setShort] = useState(false);
  const pictures = usePictures();
  const create = useCreateBug();
  const once = useSendOnce();

  const submit = () => {
    if (body.trim().length < BUG_MIN) {
      setShort(true);
      document.getElementById("bug-body")?.focus();
      return;
    }
    const values = { body: body.trim(), page: pageBeforeFeedback(), images: pictures.ids };
    const key = once.start(values);
    if (!key) return;
    create.mutate(
      { body: values, key },
      {
        onSuccess: () => {
          once.sent();
          setBody("");
          pictures.clear();
          dialog.current?.close();
          toast(t("bug.sent"));
        },
        onSettled: once.settled,
      },
    );
  };

  return (
    <FeedbackDialog ref={dialog} title={t("bug.report")} icon={Bug} variant="secondary" pictures={pictures} note={t("bug.privacy")} error={create.isError ? errorText(create.error) : null} busy={create.isPending} onSubmit={submit}>
      <LongText
        id="bug-body"
        label={t("bug.label")}
        value={body}
        autoFocus
        error={short ? t("titleShort", { min: BUG_MIN }) : null}
        onChange={(v) => {
          setBody(v);
          setShort(false);
        }}
      />
      <ImagePicker form={pictures} />
    </FeedbackDialog>
  );
}
