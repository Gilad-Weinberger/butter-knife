"use client";
import { ExternalLink, Link2, Loader2, Puzzle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useId, useState, type ReactNode } from "react";
import { MOODLE_GUIDE } from "@/components/onboarding/feed-guides";
import { ScreenshotGuide, type GuideStep } from "@/components/onboarding/ScreenshotGuide";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import { previewFeed, useActiveSemester, useCreateFeed, useSemesters } from "@/lib/api-client/queries";
import { useExtension } from "@/lib/extension/use-extension";
import type { FeedPreview, UserFeedKind } from "@/shared/contracts/feeds";
import { FormError, PreviewBox } from "./ConnectParts";
import { cheeseforkProblem, useCheeseforkConnect } from "./use-cheesefork-connect";

type Hint = "notUrl" | "wrongHost" | "pageNotExport" | "otherYear" | null;

const DEV_FIXTURES = process.env.NODE_ENV === "development";

/** Instant, client-side checks for the common mistakes (PRD §5.3 A edge cases). The server re-checks everything. */
export function feedHint(kind: UserFeedKind, raw: string, moodleHost: string | null): Hint {
  const value = raw.trim();
  if (!value) return null;
  let url: URL;
  try {
    url = new URL(value.replace(/^webcals?:\/\//i, "https://"));
  } catch {
    return "notUrl";
  }
  if (DEV_FIXTURES && url.origin === "http://localhost:4010") return null;
  if (kind === "moodle") {
    if (!/^moodle\d{2}\.technion\.ac\.il$/i.test(url.hostname)) return "wrongHost";
    if (!url.pathname.includes("export_execute") || !url.searchParams.get("authtoken")) return "pageNotExport";
    if (moodleHost && url.hostname !== moodleHost) return "otherYear";
  }
  if (kind === "cheesefork" && !/cheesefork/i.test(url.hostname)) return "wrongHost";
  return null;
}

/**
 * Connecting Moodle or CheeseFork with a calendar link: paste, check, connect. Shared by
 * onboarding (submit in the wizard's footer) and Settings → Plugins (submit under the fields).
 */
export function useFeedLinkForm(kind: Extract<UserFeedKind, "moodle" | "cheesefork">, onConnected: () => void) {
  const t = useTranslations("onboarding");
  const semester = useActiveSemester();
  const sems = useSemesters();
  const create = useCreateFeed();
  const ext = useExtension();
  const cheesefork = useCheeseforkConnect(semester);
  const [url, setUrl] = useState("");
  const [preview, setPreview] = useState<FeedPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const moodleHost = sems.data?.semesters.find((s) => s.code === semester)?.moodleHost ?? null;
  const hint = feedHint(kind, url, moodleHost);
  const blocking = hint !== null && hint !== "otherYear";

  const errorText = (e: unknown) => {
    const code = e instanceof ApiError ? e.code : "generic";
    const known = ["feed_auth_failed", "feed_not_ics", "feed_unreachable", "host_not_allowed", "invalid_feed_url", "rate_limited"];
    return t(`errors.${known.includes(code) ? code : "generic"}`);
  };

  const check = async () => {
    if (!semester) return;
    setChecking(true);
    setError(null);
    setPreview(null);
    try {
      setPreview(await previewFeed({ kind, url: url.trim(), semester }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setChecking(false);
    }
  };

  const connect = async () => {
    if (!semester) return;
    setError(null);
    try {
      const res = await create.mutateAsync({ kind, url: url.trim(), semester });
      if (res.firstSync.result === "failed") setError(t("errors.firstSyncFailed"));
      else onConnected();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const edit = (value: string) => {
    setUrl(value);
    setPreview(null);
    setError(null);
  };

  const auto = {
    /** Only CheeseFork: Moodle's automatic way is its own form (MoodleAutoConnect). */
    available: kind === "cheesefork" && ext.installed === true && Boolean(semester),
    state: cheesefork.state,
    cancel: cheesefork.cancel,
    run: async () => {
      edit("");
      if ((await cheesefork.run()) === "ok") onConnected();
    },
  };

  return { auto, kind, url, edit, preview, checking, connecting: create.isPending, error, hint, blocking, moodleHost, check, connect, canCheck: Boolean(url.trim() && !blocking && !checking && semester) };
}
export type FeedLinkForm = ReturnType<typeof useFeedLinkForm>;

export function FeedLinkFields({ form }: { form: FeedLinkForm }) {
  const { kind, url, hint, blocking, moodleHost } = form;
  const t = useTranslations("onboarding");
  const tf = useTranslations(`onboarding.${kind}`);
  const inputId = useId();
  const b = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;
  const guideSteps: GuideStep[] =
    kind === "moodle"
      ? MOODLE_GUIDE.map((shot, n) => {
          const key = `guide.s${n + 1}` as const;
          return {
            caption: tf.rich(key, { b }),
            alt: tf(`guide.alt${n + 1}` as const),
            shot,
            extra:
              shot === null ? (
                <div className="rounded-input bg-surface p-3">
                  <p className="text-meta text-muted">{tf("guide.urlExampleLabel")}</p>
                  <p dir="ltr" className="mt-1 truncate rounded-input bg-paper px-3 py-2 font-mono text-meta outline-2 outline-dashed outline-lilac">
                    https://{moodleHost ?? "moodle26.technion.ac.il"}/calendar/export_execute.php?userid=…&amp;authtoken=…
                  </p>
                </div>
              ) : undefined,
          };
        })
      : (["step1", "step2", "step3"] as const).map((k) => ({ caption: tf(k), alt: tf(k) }));

  return (
    <>
      {form.auto.available && <CheeseforkAuto auto={form.auto} />}
      {kind === "moodle" && moodleHost && (
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            href={`https://${moodleHost}/calendar/export.php`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 items-center gap-2 rounded-pill bg-ink px-4 text-body font-semibold text-bg hover:opacity-90"
          >
            <ExternalLink className="size-4" aria-hidden />
            {t("guide.openExport")}
          </a>
          <span className="text-meta text-muted">{t("guide.openExportHint")}</span>
        </div>
      )}
      <ScreenshotGuide steps={guideSteps} />
      <label htmlFor={inputId} className="mt-6 block text-meta font-semibold text-muted">
        {tf("label")}
      </label>
      <div className="mt-1 flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
        <Link2 className="size-4 text-muted" aria-hidden />
        <input
          id={inputId}
          dir="ltr"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={url}
          onChange={(e) => form.edit(e.target.value)}
          placeholder={tf("placeholder")}
          aria-invalid={blocking || undefined}
          aria-describedby={`${inputId}-hint`}
          className="h-12 w-full bg-transparent text-body outline-none"
        />
      </div>
      <p id={`${inputId}-hint`} role="status" className={`mt-2 min-h-5 text-meta ${blocking ? "text-overdue-ink" : "text-muted"}`}>
        {hint ? t(`hints.${hint}`) : t("privacy")}
      </p>
    </>
  );
}

/** "Get it for me": the extension reads the link from CheeseFork. The by-hand way stays below it. */
function CheeseforkAuto({ auto }: { auto: FeedLinkForm["auto"] }) {
  const t = useTranslations("onboarding.cheesefork.auto");
  const problem = cheeseforkProblem(auto.state);
  return (
    <>
      <div className="mb-5 grid gap-2 rounded-tile bg-paper p-4">
        <p className="font-semibold">{t("title")}</p>
        <p className="text-meta">{t("body")}</p>
        <div className="flex flex-wrap items-center gap-3">
          {auto.state === "running" ? (
            <>
              <span className="inline-flex h-10 items-center gap-2 font-semibold" role="status">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                {t("running")}
              </span>
              <button type="button" className="text-meta text-muted underline" onClick={auto.cancel}>
                {t("cancel")}
              </button>
            </>
          ) : (
            <Button onClick={() => void auto.run()}>
              <Puzzle className="size-4" aria-hidden />
              {t("start")}
            </Button>
          )}
        </div>
        {problem && (
          <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-meta text-overdue-ink">
            {t(`error.${problem}`)}
          </p>
        )}
      </div>
      <p className="mb-2 text-meta font-semibold text-muted">{t("orByHand")}</p>
    </>
  );
}

/** The check's answer, then any error. Outside the fields: an error can outlive them. */
export function FeedLinkResult({ form }: { form: FeedLinkForm }) {
  const t = useTranslations("onboarding");
  return (
    <>
      {form.preview && (
        <PreviewBox preview={form.preview} events={form.kind === "cheesefork"}>
          {form.preview.events === 0 && <p className="mt-2 text-meta">{t("emptyCalendar")}</p>}
        </PreviewBox>
      )}
      <FormError>{form.error}</FormError>
    </>
  );
}

export function FeedLinkSubmit({ form }: { form: FeedLinkForm }) {
  const t = useTranslations("onboarding");
  return form.preview ? (
    <Button onClick={form.connect} disabled={form.connecting}>
      {form.connecting && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {form.connecting ? t("syncing") : t("connect")}
    </Button>
  ) : (
    <Button onClick={form.check} disabled={!form.canCheck}>
      {form.checking && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {t("checkLink")}
    </Button>
  );
}
