"use client";
import { CheckCircle2, ExternalLink, KeyRound, Link2, Loader2, Puzzle, ShieldCheck, UserRound } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { ApiError } from "@/lib/api-client/fetcher";
import { previewFeed, useActiveSemester, useCreateFeed, useFeeds } from "@/lib/api-client/queries";
import { captureGrppLink, ExtensionError } from "@/lib/extension/bridge";
import { useExtension } from "@/lib/extension/use-extension";
import type { FeedPreview } from "@/shared/contracts/feeds";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";
import { useSkip } from "./use-skip";

const GRPP_ORIGIN = "https://grades.cs.technion.ac.il";
const LINK_RE = /^https:\/\/grades\.cs\.technion\.ac\.il\/cal\/[^/\s]+\/[^/\s]+\/?$/i;
const DEV_LINK_RE = /^http:\/\/localhost:4010\/cal\/[^/\s]+\/[^/\s]+\/?$/;

/** Same rule as server/ingest/feed-url.ts grppCalendarUrl (the server re-checks the link). */
function calendarUrl(uid: string, password: string): string {
  return `${GRPP_ORIGIN}/cal/${encodeURIComponent(uid.trim())}/${encodeURIComponent(password)}`;
}

function linkOk(v: string): boolean {
  const t = v.trim();
  return LINK_RE.test(t) || (process.env.NODE_ENV === "development" && DEV_LINK_RE.test(t));
}

/**
 * GR++ (grades.cs): CS homework deadlines from the student's GR++ calendar link (GR++ →
 * Settings → Auto-update, at the bottom of the page). With the extension, it fetches the link
 * itself. Typing the user ID and calendar password stays as a fallback. The link is stored
 * only in Vault and shown masked.
 */
export function GrppStep() {
  const t = useTranslations("onboarding.grpp");
  const to = useTranslations("onboarding");
  const router = useRouter();
  const ids = { uid: useId(), pw: useId(), link: useId() };
  const semester = useActiveSemester();
  const feeds = useFeeds();
  const create = useCreateFeed();
  const skip = useSkip("grpp");
  const { path, needs } = useOnboardingFlow();
  const ext = useExtension();
  const [mode, setMode] = useState<"link" | "fields">("link");
  const [uid, setUid] = useState("");
  const [password, setPassword] = useState("");
  const [link, setLink] = useState("");
  const [preview, setPreview] = useState<FeedPreview | null>(null);
  const [checking, setChecking] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [replace, setReplace] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const existing = feeds.data?.find((f) => f.kind === "grpp" && f.semester === semester);
  const url = mode === "link" ? link.trim() : uid.trim() && password ? calendarUrl(uid, password) : "";
  const urlOk = mode === "fields" || linkOk(link);
  const next = () => router.push(`/app/onboarding/${nextStep("grpp", path, needs)}`);

  const errorText = (e: unknown) => {
    const code = e instanceof ApiError ? e.code : "generic";
    if (code === "feed_auth_failed") return t("errors.auth");
    const known = ["feed_not_ics", "feed_unreachable", "host_not_allowed", "invalid_feed_url", "rate_limited"];
    return to(`errors.${known.includes(code) ? code : "generic"}`);
  };
  const edited = () => {
    setPreview(null);
    setError(null);
  };

  const check = async (value = url) => {
    if (!semester || !value) return;
    setChecking(true);
    edited();
    try {
      setPreview(await previewFeed({ kind: "grpp", url: value, semester }));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setChecking(false);
    }
  };

  const fetchLink = async () => {
    abort.current?.abort();
    const ctrl = new AbortController();
    abort.current = ctrl;
    setFetching(true);
    edited();
    try {
      const out = await captureGrppLink(ctrl.signal);
      if (out.kind === "link") {
        setMode("link");
        setLink(out.link);
        await check(out.link);
      } else {
        setError(out.kind === "timeout" ? t("errors.timeout") : t("errors.closed"));
      }
    } catch (e) {
      if (ctrl.signal.aborted) return;
      setError(e instanceof ExtensionError && e.code === "bad_request" ? t("errors.oldExtension") : t("errors.extension"));
    } finally {
      if (!ctrl.signal.aborted) setFetching(false);
    }
  };

  const connect = async () => {
    if (!semester || !url) return;
    setError(null);
    try {
      const res = await create.mutateAsync({ kind: "grpp", url, semester });
      setPassword("");
      setLink("");
      if (res.firstSync.result === "failed") setError(to("errors.firstSyncFailed"));
      else next();
    } catch (e) {
      setError(errorText(e));
    }
  };

  const showForm = !existing || replace;
  const input = "h-12 w-full bg-transparent text-body outline-none";
  const b = (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>;

  return (
    <OnboardingFrame
      step="grpp"
      title={t("title")}
      subtitle={t("sub")}
      footer={
        <>
          {!existing && (
            <Button variant="ghost" onClick={skip}>
              {t("notCs")}
            </Button>
          )}
          {existing && !replace ? (
            <Button onClick={next}>{to("continue")}</Button>
          ) : preview ? (
            <Button onClick={connect} disabled={create.isPending}>
              {create.isPending && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {create.isPending ? to("syncing") : to("connect")}
            </Button>
          ) : (
            <Button onClick={() => check()} disabled={!url || !urlOk || checking || fetching || !semester}>
              {checking && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {to("checkLink")}
            </Button>
          )}
        </>
      }
    >
      {existing && !replace && (
        <div className="flex items-center gap-3 rounded-tile bg-paper p-4">
          <CheckCircle2 className="size-5 text-pickle" aria-hidden />
          <div className="flex-1">
            <p className="font-semibold">{to("connected")}</p>
            <p className="text-meta text-muted" dir="ltr">
              {existing.mask}
            </p>
          </div>
          <Button variant="ghost" onClick={() => setReplace(true)}>
            {to("replaceLink")}
          </Button>
        </div>
      )}

      {showForm && (
        <>
          {ext.installed && (
            <div className="mb-5 grid gap-2 rounded-tile bg-paper p-4">
              <p className="font-semibold">{t("autoTitle")}</p>
              <p className="text-meta">{t.rich("autoBody", { b })}</p>
              <div className="flex flex-wrap items-center gap-3">
                {fetching ? (
                  <>
                    <span className="inline-flex h-10 items-center gap-2 font-semibold" role="status">
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      {t("autoWaiting")}
                    </span>
                    <button
                      type="button"
                      className="text-meta text-muted underline"
                      onClick={() => {
                        abort.current?.abort();
                        setFetching(false);
                      }}
                    >
                      {t("cancel")}
                    </button>
                  </>
                ) : (
                  <Button onClick={fetchLink}>
                    <Puzzle className="size-4" aria-hidden />
                    {t("auto")}
                  </Button>
                )}
              </div>
            </div>
          )}

          {mode === "link" ? (
            <>
              {ext.installed && <p className="mb-2 text-meta font-semibold text-muted">{t("orByHand")}</p>}
              <ol className="grid list-decimal gap-1 ps-5 text-meta">
                <li>
                  {t("s1")}{" "}
                  <a href={GRPP_ORIGIN} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold underline">
                    {t("open")}
                    <ExternalLink className="size-3.5" aria-hidden />
                  </a>
                </li>
                <li>{t.rich("s2", { b })}</li>
                <li>{t.rich("s3", { b })}</li>
              </ol>
              <label htmlFor={ids.link} className="mt-4 block text-meta font-semibold text-muted">
                {t("link")}
              </label>
              <div className="mt-1 flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
                <Link2 className="size-4 text-muted" aria-hidden />
                <input
                  id={ids.link}
                  dir="ltr"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={link}
                  placeholder="https://grades.cs.technion.ac.il/cal/…"
                  aria-invalid={(link.trim() !== "" && !urlOk) || undefined}
                  onChange={(e) => (setLink(e.target.value), edited())}
                  className={input}
                />
              </div>
              {link.trim() !== "" && !urlOk && <p className="mt-1 text-meta text-overdue-ink">{t("linkHint")}</p>}
            </>
          ) : (
            <div className="grid gap-3">
              <div>
                <label htmlFor={ids.uid} className="block text-meta font-semibold text-muted">
                  {t("uid")}
                </label>
                <div className="mt-1 flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
                  <UserRound className="size-4 text-muted" aria-hidden />
                  <input id={ids.uid} dir="ltr" inputMode="numeric" autoComplete="off" spellCheck={false} value={uid} onChange={(e) => (setUid(e.target.value), edited())} className={input} />
                </div>
              </div>
              <div>
                <label htmlFor={ids.pw} className="block text-meta font-semibold text-muted">
                  {t("password")}
                </label>
                <div className="mt-1 flex items-center gap-2 rounded-input bg-paper px-3 ring-within">
                  <KeyRound className="size-4 text-muted" aria-hidden />
                  <input id={ids.pw} dir="ltr" type="password" autoComplete="off" value={password} onChange={(e) => (setPassword(e.target.value), edited())} className={input} />
                </div>
                <p className="mt-1 text-meta text-muted">{t("passwordHint")}</p>
              </div>
            </div>
          )}
          <button type="button" onClick={() => (setMode(mode === "link" ? "fields" : "link"), edited())} className="mt-3 text-meta text-muted underline">
            {mode === "link" ? t("useFields") : t("useLink")}
          </button>

          <p className="mt-4 flex items-start gap-2 text-meta text-muted">
            <ShieldCheck className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("privacy")}
          </p>
        </>
      )}

      {preview && (
        <div className="mt-4 rounded-tile bg-sky p-4 text-sky-ink" role="status">
          <p className="font-semibold">{to("foundAssignments", { count: preview.assignments, courses: preview.courses.length })}</p>
          {preview.courses.length > 0 && (
            <ul className="mt-3 flex flex-wrap gap-1.5">
              {preview.courses.map((c) => (
                <li key={`${c.number}-${c.name}`} className="rounded-pill bg-surface/70 px-2.5 py-1 text-meta">
                  {c.number && (
                    <span dir="ltr" className="font-mono">
                      {c.number}{" "}
                    </span>
                  )}
                  {c.name}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
          {error}
        </p>
      )}
    </OnboardingFrame>
  );
}
