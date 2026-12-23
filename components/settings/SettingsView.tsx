"use client";
import { ArrowLeft, Blocks, BookOpen, Download, Shield, UserRound, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { CourseListEditor, draftToPut, toDraft, type DraftCourse } from "@/components/onboarding/CourseListEditor";
import { PluginsSection } from "@/components/plugins/PluginsSection";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { Toaster } from "@/components/ui/Toaster";
import { api, ApiError } from "@/lib/api-client/fetcher";
import { useActiveSemester, useEnrollments, useMe, usePatchMe, usePutEnrollments } from "@/lib/api-client/queries";
import { announce, toastError } from "@/lib/stores/toast";
import { applyTheme } from "@/lib/theme";
import { FACULTIES, type Faculty } from "@/shared/domain/faculty";
import { SETTINGS_SECTIONS, parsePluginTab, parseSettingsHash, type SettingsSection } from "@/shared/domain/plugins";

const SECTION_ICONS: Record<SettingsSection, LucideIcon> = { account: UserRound, plugins: Blocks, courses: BookOpen, privacy: Shield };

const subscribeHash = (cb: () => void) => {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
};
const readHash = () => window.location.hash.slice(1);

/** Settings (PRD §5.6): one section at a time, picked from a floating rail on the inline-start edge. */
export function SettingsView() {
  const t = useTranslations("settings");
  // The section is in the URL hash, so /app/settings#plugins/moodle deep-links.
  const hash = useSyncExternalStore(subscribeHash, readHash, () => "");
  const { section: active, plugin } = parseSettingsHash(hash);
  return (
    <div className="w-full self-start pb-24 sm:pb-10 sm:ps-20">
      <div className="mx-auto grid w-full max-w-2xl gap-4">
        <Link href="/app" className="inline-flex w-fit items-center gap-1.5 rounded-pill px-3 py-1.5 text-meta font-semibold text-muted hover:bg-surface">
          <ArrowLeft className="rtl-flip size-4" aria-hidden /> {t("back")}
        </Link>
        <h1 className="font-display text-display font-black">{t("title")}</h1>
        {active === "account" && <Account />}
        {active === "plugins" && <PluginsSection plugin={plugin} tab={parsePluginTab(hash)} />}
        {active === "courses" && <Courses />}
        {active === "privacy" && <Privacy />}
      </div>
      <SettingsRail active={active} />
      <Toaster />
    </div>
  );
}

/**
 * A thin floating rail, fixed to the inline-start edge: the right edge in Hebrew, as the owner asked.
 * Icons only; the label slides out on hover or keyboard focus. On phones it is a bottom bar.
 */
function SettingsRail({ active }: { active: SettingsSection }) {
  const t = useTranslations("settings");
  return (
    <nav
      aria-label={t("sections")}
      className="fixed inset-x-3 bottom-3 z-30 flex justify-around gap-1 rounded-card bg-surface p-1.5 shadow-md sm:inset-x-auto sm:start-3 sm:top-1/2 sm:bottom-auto sm:-translate-y-1/2 sm:flex-col sm:justify-start"
    >
      {SETTINGS_SECTIONS.map((id) => {
        const Icon = SECTION_ICONS[id];
        return (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "page" : undefined}
            className="group/rail relative grid size-11 place-items-center rounded-tile text-muted outline-none hover:bg-paper hover:text-ink focus-visible:shadow-(--focus-ring) aria-[current=page]:bg-ink aria-[current=page]:text-bg"
          >
            <Icon className="size-5" aria-hidden />
            <span className="sr-only sm:not-sr-only sm:pointer-events-none sm:absolute sm:top-1/2 sm:start-full sm:ms-2 sm:-translate-y-1/2 sm:rounded-pill sm:bg-ink sm:px-3 sm:py-1 sm:text-meta sm:font-semibold sm:whitespace-nowrap sm:text-bg sm:opacity-0 sm:shadow-md sm:transition-opacity sm:duration-(--dur-fast) sm:group-hover/rail:opacity-100 sm:group-focus-visible/rail:opacity-100">
              {t(id)}
            </span>
          </a>
        );
      })}
    </nav>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 rounded-card bg-surface p-6 shadow-sm">
      <h2 id={`${id}-title`} className="font-display text-title font-black">
        {title}
      </h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T | null; options: Array<{ value: T; label: string }>; onChange: (v: T) => void }) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="text-meta font-semibold text-muted">{label}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button key={o.value} type="button" aria-pressed={value === o.value} onClick={() => onChange(o.value)} className="rounded-pill bg-paper px-4 py-1.5 text-meta font-semibold aria-pressed:bg-ink aria-pressed:text-bg">
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function Account() {
  const t = useTranslations("settings");
  const ts = useTranslations("shell.theme");
  const tf = useTranslations("faculties");
  const me = useMe();
  const patch = usePatchMe();
  if (!me.data) return <div className="h-48 animate-pulse rounded-card bg-surface" />;
  return (
    <Section id="account" title={t("account")}>
      <div className="grid gap-5">
        <Choice
          label={t("language")}
          value={me.data.locale}
          options={[
            { value: "he", label: "עברית" },
            { value: "en", label: "English" },
          ]}
          onChange={async (l) => {
            await patch.mutateAsync({ locale: l });
            window.location.reload();
          }}
        />
        <div className="grid gap-1.5">
          <label htmlFor="faculty" className="text-meta font-semibold text-muted">
            {t("faculty")}
          </label>
          <select
            id="faculty"
            value={me.data.faculty ?? ""}
            disabled={patch.isPending}
            onChange={(e) => patch.mutate({ faculty: e.target.value as Faculty }, { onSuccess: () => announce(t("saved")), onError: () => toastError(t("saveFailed")) })}
            className="h-11 w-full max-w-sm rounded-input bg-paper px-3 text-body outline-none focus-visible:shadow-(--focus-ring)"
          >
            {me.data.faculty === null && (
              <option value="" disabled>
                {t("facultyNone")}
              </option>
            )}
            {FACULTIES.map((f) => (
              <option key={f} value={f}>
                {tf(f)}
              </option>
            ))}
          </select>
        </div>
        <Choice
          label={t("theme")}
          value={me.data.theme}
          options={(["light", "dark", "system"] as const).map((v) => ({ value: v, label: ts(v) }))}
          onChange={(th) => {
            applyTheme(th);
            patch.mutate({ theme: th });
          }}
        />
        <Choice
          label={t("gender")}
          value={me.data.grammaticalGender}
          options={(["f", "m", "plural"] as const).map((v) => ({ value: v, label: t(`genderOption.${v}`) }))}
          onChange={(g) => patch.mutate({ grammaticalGender: g })}
        />
        <p className="text-meta text-muted">{t("genderHint")}</p>
      </div>
    </Section>
  );
}

function Courses() {
  const t = useTranslations("settings");
  const semester = useActiveSemester();
  const enrollments = useEnrollments(semester);
  const put = usePutEnrollments();
  const [draft, setDraft] = useState<DraftCourse[] | null>(null);
  const current = draft ?? (enrollments.data ?? []).map(toDraft);
  return (
    <Section id="courses" title={t("courses")}>
      {!semester || enrollments.isPending ? (
        <div className="h-24 animate-pulse rounded-tile bg-paper" />
      ) : (
        <>
          <CourseListEditor semester={semester} draft={current} onChange={setDraft} />
          {draft && (
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setDraft(null)}>
                {t("cancel")}
              </Button>
              <Button
                disabled={put.isPending}
                onClick={() =>
                  put.mutate(
                    { semester, courses: draftToPut(current) },
                    { onSuccess: () => (setDraft(null), announce(t("saved"))), onError: () => toastError(t("saveFailed")) },
                  )
                }
              >
                {t("save")}
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function Privacy() {
  const t = useTranslations("settings");
  const [typed, setTyped] = useState("");
  const [step, setStep] = useState<0 | 1>(0);
  const [busy, setBusy] = useState(false);
  const word = t("deleteWord");
  const me = useMe();
  const patch = usePatchMe();
  return (
    <Section id="privacy" title={t("privacy")}>
      <p className="text-body text-muted">{t("exportBody")}</p>
      <a href="/api/v1/me/export" className="mt-3 inline-flex items-center gap-2 rounded-pill bg-paper px-4 py-2 text-meta font-semibold" download>
        <Download className="size-4" aria-hidden /> {t("export")}
      </a>
      <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-meta text-muted">
        <Link href="/privacy" className="underline underline-offset-2 hover:text-ink">
          {t("privacyPolicy")}
        </Link>
        <Link href="/terms" className="underline underline-offset-2 hover:text-ink">
          {t("termsOfService")}
        </Link>
      </p>
      {me.data && (
        <>
          <hr className="my-6 border-line" />
          <Switch
            label={t("analytics")}
            hint={t("analyticsHint")}
            on={me.data.prefs.analytics !== false}
            busy={patch.isPending}
            onChange={(on) => patch.mutate({ prefs: { analytics: on } }, { onSuccess: () => announce(t("saved")), onError: () => toastError(t("saveFailed")) })}
          />
        </>
      )}
      <hr className="my-6 border-line" />
      <h3 className="font-semibold text-overdue-ink">{t("deleteTitle")}</h3>
      <p className="mt-1 text-body text-muted">{t("deleteBody")}</p>
      {step === 0 ? (
        <Button variant="danger" className="mt-3" onClick={() => setStep(1)}>
          {t("deleteStart")}
        </Button>
      ) : (
        <div className="mt-3 grid gap-2 rounded-tile bg-overdue-tint p-4 text-overdue-ink">
          <label className="text-meta font-semibold">
            {t("deleteConfirm", { word })}
            <input value={typed} onChange={(e) => setTyped(e.target.value)} className="mt-1 h-10 w-full rounded-input bg-surface px-3 text-ink outline-none focus:shadow-(--focus-ring)" autoComplete="off" />
          </label>
          <div className="flex gap-2">
            <Button
              variant="danger"
              className="bg-overdue-ink! text-off-white!"
              disabled={typed.trim() !== word || busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api("/api/v1/me", null, { method: "DELETE", body: { confirm: "DELETE" } });
                  window.location.assign("/");
                } catch (e) {
                  toastError(e instanceof ApiError ? e.message : t("deleteFailed"));
                  setBusy(false);
                }
              }}
            >
              {t("deleteFinal")}
            </Button>
            <Button variant="ghost" onClick={() => (setStep(0), setTyped(""))}>
              {t("cancel")}
            </Button>
          </div>
        </div>
      )}
    </Section>
  );
}
