"use client";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleAlert, ExternalLink, LoaderCircle, Upload, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import { submitHomework, uploadHomework, useHomework } from "@/lib/api-client/moodle-queries";
import { invalidatePlanning } from "@/lib/api-client/queries";
import { formatDateTime, formatSize, formatTime } from "@/lib/format";
import { useUi } from "@/lib/stores/ui";
import { UPLOAD_MAX_BYTES, type MoodleHomework, type SubmitResult } from "@/shared/contracts/moodle-homework";
import type { ItemDetail } from "@/shared/contracts/planning";
import { typeAllowed, validFileName } from "@/shared/domain/file-types";

/** Errors after which nothing was handed in, for sure. Any other failure of the last step is "we don't know". */
const NOTHING_SENT = new Set(["conflict", "validation_failed", "invalid_request", "moodle_attempt_expired", "rate_limited", "feed_unreachable", "unauthenticated", "forbidden", "not_found", "payload_too_large", "maintenance"]);
const BAR = "flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-line bg-surface px-5 py-3";

type Step = { at: "choose" } | { at: "review" } | { at: "sending"; sent: number } | { at: "end"; result: SubmitResult };

/** Choose files → review → send → what Moodle has. Nothing leaves the browser before "Yes, submit". */
export function MoodleSubmit({ item, header, onBack, onClose, page }: { item: ItemDetail; header: ReactNode; onBack: () => void; onClose?: () => void; page: boolean }) {
  const t = useTranslations("submit");
  const ti = useTranslations("item");
  const tc = useTranslations("common");
  const locale = useLocale();
  const qc = useQueryClient();
  const q = useHomework(item.id);
  const setLocked = useUi((s) => s.setPeekLocked);
  const [step, setStep] = useState<Step>({ at: "choose" });
  const [files, setFiles] = useState<File[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const body = useRef<HTMLDivElement>(null);
  const sending = step.at === "sending";

  // Each step starts with its text, also for a screen reader.
  useEffect(() => body.current?.focus({ preventScroll: true }), [step.at]);
  useEffect(() => {
    if (!sending) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    setLocked(true);
    return () => {
      window.removeEventListener("beforeunload", warn);
      setLocked(false);
    };
  }, [sending, setLocked]);

  const send = async () => {
    if (started.current) return; // a double click
    started.current = true;
    setError(null);
    setStep({ at: "sending", sent: 0 });
    try {
      let receipt: string | null = null;
      try {
        // Always from the start: Moodle refuses the same file twice in one upload.
        for (const [n, file] of files.entries()) {
          receipt = (await uploadHomework(item.id, file, receipt)).receipt;
          setStep({ at: "sending", sent: n + 1 });
        }
      } catch (e) {
        setError(t(e instanceof ApiError && e.status === 429 ? "error.tooMany" : "error.upload"));
        return setStep({ at: "review" });
      }
      let result: SubmitResult;
      try {
        result = await submitHomework(item.id, { receipt: receipt!, acceptStatement: agreed });
      } catch (e) {
        if (e instanceof ApiError && NOTHING_SENT.has(e.code)) {
          setError(t(e.status === 429 ? "error.tooMany" : "error.notSent"));
          setStep({ at: "review" });
          if (e.code === "conflict") void q.refetch(); // something changed on Moodle: show what
          return;
        }
        result = { state: "unconfirmed", at: null, url: q.data?.url ?? null };
      }
      setStep({ at: "end", result });
      if (result.state === "done") invalidatePlanning(qc);
    } finally {
      started.current = false;
    }
  };

  const frame = (content: ReactNode, bar: ReactNode) => (
    <>
      <div className={`grid min-h-0 gap-5 px-5 pb-6 ${page ? "sm:px-8" : "flex-1 content-start overflow-y-auto overscroll-contain"}`}>
        {header}
        <div ref={body} tabIndex={-1} data-step className="grid gap-4 outline-none">
          {content}
        </div>
      </div>
      <div className={`${BAR} ${page ? "sticky bottom-0 rounded-b-card sm:px-8" : ""}`}>{bar}</div>
    </>
  );
  const back = (
    <Button variant="secondary" onClick={onBack}>
      {t("back")}
    </Button>
  );
  const moodleUrl = (step.at === "end" ? step.result.url : null) ?? q.data?.url ?? item.url;
  const inMoodle = moodleUrl && (
    <a href={moodleUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-pill bg-ink px-5 font-semibold text-bg hover:opacity-90 focus-visible:shadow-(--focus-ring) focus-visible:outline-none">
      {ti("openSource", { site: "Moodle" })} <ExternalLink aria-hidden className="size-4" />
    </a>
  );

  if (step.at === "end") {
    const { state, at } = step.result;
    const close = (
      <Button variant={state === "done" ? "primary" : "secondary"} onClick={onClose ?? onBack}>
        {tc("close")}
      </Button>
    );
    return state === "done"
      ? frame(
          <>
            <p role="status" className="flex items-center gap-3 text-title font-bold">
              <span className="grid size-9 shrink-0 place-items-center rounded-pill bg-ink text-bg">
                <Check aria-hidden className="size-5" />
              </span>
              {t("done", { time: formatTime(at ?? new Date().toISOString(), locale) })}
            </p>
            <FileList files={files} />
          </>,
          close,
        )
      : frame(<Notice alert>{t(`result.${state}`)}</Notice>, <>{close}{inMoodle}</>);
  }
  if (q.isPending || (q.isFetching && !sending)) return frame(<p role="status" className="flex items-center gap-2 text-muted"><LoaderCircle aria-hidden className="size-4 animate-spin" /> {t("checking")}</p>, back);
  if (q.isError)
    return frame(
      <Notice alert>{t("error.check")}</Notice>,
      <>
        {back}
        <Button onClick={() => void q.refetch()}>{tc("retry")}</Button>
      </>,
    );
  const hw = q.data;
  if (hw.reason) return frame(<Notice>{t(`reason.${hw.reason}`)}</Notice>, <>{back}{inMoodle}</>);

  if (step.at === "choose")
    return frame(
      <Choose hw={hw} files={files} setFiles={(next) => { setFiles(next); setError(null); }} moodleUrl={moodleUrl} />,
      <>
        {back}
        <Button disabled={files.length === 0} onClick={() => setStep({ at: "review" })}>
          {t("continue")}
        </Button>
      </>,
    );

  const course = item.course ? (locale === "en" && item.course.nameEn ? item.course.nameEn : item.course.nameHe) : "";
  return frame(
    <>
      <h2 className="font-semibold">{t("reviewTitle", { course, title: `\u2068${item.title}\u2069` })}</h2>
      <FileList files={files} sent={sending ? step.sent : undefined} />
      {hw.current && hw.current.files.length > 0 && (
        <Notice>
          {t(hw.current.status === "submitted" ? "replaces" : "replacesDraft")} <Names names={hw.current.files.map((f) => f.name)} />
          {hw.current.modifiedAt && <span className="text-muted"> ({formatDateTime(hw.current.modifiedAt, locale)})</span>}
        </Notice>
      )}
      {hw.late && <Notice>{t("late")}</Notice>}
      {hw.team && <Notice>{t("team")}</Notice>}
      {hw.statement && (
        <label className="flex items-start gap-3 rounded-tile bg-paper p-3">
          <input type="checkbox" checked={agreed} disabled={sending} onChange={(e) => setAgreed(e.target.checked)} className="mt-1 size-4 shrink-0 accent-(--accent)" />
          <span dir="auto" className="whitespace-pre-line">
            {hw.statement}
          </span>
        </label>
      )}
      {error && <Notice alert>{error}</Notice>}
      {sending && (
        <p role="status" className="flex items-center gap-2 text-meta text-muted">
          <LoaderCircle aria-hidden className="size-4 animate-spin" />
          {step.sent < files.length ? t("sendingFile", { n: step.sent + 1, total: files.length }) : t("submitting")}
        </p>
      )}
    </>,
    <>
      <Button variant="secondary" disabled={sending} onClick={() => setStep({ at: "choose" })}>
        {t("back")}
      </Button>
      <Button disabled={sending || (hw.statement !== null && !agreed)} onClick={() => void send()}>
        {t("yes")}
      </Button>
    </>,
  );
}

function Choose({ hw, files, setFiles, moodleUrl }: { hw: MoodleHomework; files: File[]; setFiles: (files: File[]) => void; moodleUrl: string | null }) {
  const t = useTranslations("submit");
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [problems, setProblems] = useState<string[]>([]);
  const [tooBig, setTooBig] = useState(false);
  const limit = Math.min(hw.maxBytes ?? Infinity, UPLOAD_MAX_BYTES);

  const add = (incoming: File[]) => {
    const next = [...files];
    const said: string[] = [];
    let big = false;
    for (const f of incoming) {
      const name = f.name.normalize("NFC");
      const why = !validFileName(f.name)
        ? "badName"
        : f.size === 0
          ? "empty"
          : !typeAllowed(f.name, hw.extensions)
            ? "type"
            : hw.maxBytes !== null && f.size > hw.maxBytes
              ? "moodleLimit"
              : f.size > UPLOAD_MAX_BYTES
                ? "tooBig"
                : next.some((x) => x.name.normalize("NFC") === name)
                  ? "twice"
                  : next.length >= hw.maxFiles && hw.maxFiles > 1
                    ? "tooMany"
                    : null;
      if (why) {
        said.push(t(`problem.${why}`, { name: f.name, max: hw.maxFiles, size: formatSize(limit, locale) }));
        big ||= why === "tooBig";
      } else if (hw.maxFiles === 1) next.splice(0, 1, f); // only one fits: the last one chosen
      else next.push(f);
    }
    setProblems(said);
    setTooBig(big);
    setFiles(next);
  };

  return (
    <div
      className="grid gap-4"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        add([...e.dataTransfer.files]);
      }}
    >
      {hw.current && hw.current.files.length > 0 && (
        <p className="text-meta text-muted">
          {t(hw.current.status === "submitted" ? "already" : "alreadyDraft")} <Names names={hw.current.files.map((f) => f.name)} />
        </p>
      )}
      <button
        type="button"
        onClick={() => input.current?.click()}
        className={`grid place-items-center gap-1.5 rounded-tile border border-dashed px-4 py-8 text-center hover:bg-paper focus-visible:shadow-(--focus-ring) focus-visible:outline-none ${over ? "border-accent bg-paper" : "border-line"}`}
      >
        <Upload aria-hidden className="size-6 text-muted" />
        <span className="font-semibold">{t("drop")}</span>
        <span className="text-meta text-muted">
          {hw.extensions && (
            <>
              <bdi dir="ltr">{hw.extensions.slice(0, 8).join(" ")}{hw.extensions.length > 8 ? " …" : ""}</bdi> ·{" "}
            </>
          )}
          {t("limits", { count: hw.maxFiles, size: formatSize(limit, locale) })}
        </span>
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple={hw.maxFiles > 1}
        accept={hw.extensions?.join(",")}
        onChange={(e) => {
          add([...(e.target.files ?? [])]);
          e.target.value = ""; // so the same file can be picked again
        }}
      />
      <FileList files={files} onRemove={(f) => { setFiles(files.filter((x) => x !== f)); setProblems([]); setTooBig(false); }} />
      {problems.length > 0 && (
        <Notice alert>
          {problems.map((p) => (
            <span key={p} className="block">
              {p}
            </span>
          ))}
          {tooBig && moodleUrl && (
            <a href={moodleUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-semibold underline underline-offset-2">
              {t("bigInMoodle")}
            </a>
          )}
        </Notice>
      )}
    </div>
  );
}

const Names = ({ names }: { names: string[] }) => (
  <span className="font-semibold break-words">
    {names.map((n, i) => (
      <span key={i}>
        {i > 0 && ", "}
        <bdi>{n}</bdi>
      </span>
    ))}
  </span>
);

function FileList({ files, sent, onRemove }: { files: File[]; sent?: number; onRemove?: (file: File) => void }) {
  const t = useTranslations("submit");
  const locale = useLocale();
  if (files.length === 0) return null;
  return (
    <ul className="grid gap-1.5" aria-label={t("files")}>
      {files.map((f, n) => (
        <li key={f.name} className="flex min-h-10 items-center gap-3 rounded-tile bg-paper px-3 py-1.5">
          <span className="min-w-0 flex-1 truncate" title={f.name}>
            <bdi>{f.name}</bdi>
          </span>
          <span className="shrink-0 text-meta text-muted">{formatSize(f.size, locale)}</span>
          {sent !== undefined && (sent > n ? <Check aria-label={t("uploaded")} className="size-4 shrink-0" /> : <LoaderCircle aria-hidden className={`size-4 shrink-0 text-muted ${sent === n ? "animate-spin" : "opacity-30"}`} />)}
          {onRemove && (
            <button type="button" onClick={() => onRemove(f)} aria-label={t("remove", { name: f.name })} className="grid size-7 shrink-0 place-items-center rounded-pill text-muted hover:bg-surface hover:text-ink">
              <X aria-hidden className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

function Notice({ alert = false, children }: { alert?: boolean; children: ReactNode }) {
  return (
    <div role={alert ? "alert" : undefined} className={`flex items-start gap-2.5 rounded-tile p-3 ${alert ? "bg-overdue-tint text-overdue-ink" : "bg-paper"}`}>
      <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
