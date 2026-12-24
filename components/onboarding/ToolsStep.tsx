"use client";
import { Check, Puzzle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PluginIcon } from "@/components/plugins/plugin-style";
import { Button } from "@/components/ui/Button";
import { useActiveSemester, useFeeds, useMe, usePatchMe } from "@/lib/api-client/queries";
import { EXTENSION_ONLY, availablePlugins, pluginState, selectedTools, toggleTool, type PluginId } from "@/shared/domain/plugins";
import { OnboardingFrame } from "./OnboardingFrame";
import { nextStep } from "./steps";
import { useOnboardingFlow } from "./use-path";

/** Which tools to connect. The rest of onboarding deals only with these; unticking never disconnects one. */
export function ToolsStep() {
  const t = useTranslations("onboarding");
  const tp = useTranslations("plugins");
  const router = useRouter();
  const me = useMe();
  const feeds = useFeeds();
  const semester = useActiveSemester();
  const patch = usePatchMe();
  const flow = useOnboardingFlow();
  const [choice, setChoice] = useState<PluginId[] | null>(null);
  const [error, setError] = useState(false);

  const faculties = me.data?.faculties ?? [];
  const saved = me.data?.prefs.onboardingTools;
  const offered = availablePlugins(faculties);
  const connected = offered.filter((id) => pluginState(id, feeds.data ?? [], semester) !== "available");
  const initial = selectedTools(saved, faculties);
  // First time here: what is already connected starts ticked too.
  const tools = choice?.filter((id) => offered.includes(id)) ?? (saved ? initial : offered.filter((id) => initial.includes(id) || connected.includes(id)));
  const loading = me.isPending || feeds.isPending;

  const save = async () => {
    if (!me.data) return;
    setError(false);
    try {
      await patch.mutateAsync({
        prefs: {
          onboardingTools: tools,
          // Ticked again after a skip: offer it again.
          skippedOnboardingSteps: (me.data.prefs.skippedOnboardingSteps ?? []).filter((s) => !tools.some((id) => id === s)),
          // WeBWorK would otherwise connect by itself once Moodle and the extension are there.
          ...(connected.includes("webwork") ? {} : { disabledPlugins: tools.includes("webwork") ? [] : ["webwork" as const] }),
        },
      });
      // Next keeps this step mounted, hidden: coming back must start from what was saved.
      setChoice(null);
      router.push(`/app/onboarding/${nextStep("tools", { ...flow, tools })}`);
    } catch {
      setError(true);
    }
  };

  return (
    <OnboardingFrame
      step="tools"
      title={t("tools.title")}
      subtitle={t("tools.sub")}
      footer={
        <Button disabled={patch.isPending || loading || !me.data} onClick={() => void save()}>
          {!loading && tools.length === 0 ? t("tools.none") : t("continue")}
        </Button>
      }
    >
      {loading ? (
        <p className="text-muted">{t("loading")}</p>
      ) : (
        <div role="group" aria-label={t("tools.title")} className="grid gap-2">
          {offered.map((id) => {
            const on = tools.includes(id);
            return (
              <button
                key={id}
                type="button"
                role="checkbox"
                aria-checked={on}
                aria-labelledby={`tool-${id}`}
                aria-describedby={`tool-${id}-about`}
                onClick={() => setChoice(toggleTool(tools, id))}
                className="flex items-center gap-3 rounded-tile border-2 border-transparent bg-paper p-4 text-start outline-none focus-visible:shadow-(--focus-ring) aria-checked:border-ink"
              >
                <PluginIcon id={id} />
                <span className="min-w-0 flex-1">
                  <span id={`tool-${id}`} className="block font-semibold">
                    {tp(`${id}.name`)}
                  </span>
                  <span id={`tool-${id}-about`} className="block text-meta text-muted">
                    <span className="block">{connected.includes(id) ? t("tools.connected") : tp(`${id}.short`)}</span>
                    {EXTENSION_ONLY.includes(id) && (
                      <span className="mt-0.5 flex items-center gap-1">
                        <Puzzle className="size-3.5 shrink-0" aria-hidden />
                        {t(id === "webwork" ? "tools.needsMoodle" : "tools.needsExtension")}
                      </span>
                    )}
                  </span>
                </span>
                <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-input border-2 ${on ? "border-ink bg-ink text-bg" : "border-(--line-dash)"}`}>
                  {on && <Check className="size-4" strokeWidth={3} />}
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-4 text-meta text-muted">{t("tools.later")}</p>
      {error && (
        <p role="alert" className="mt-4 rounded-tile bg-overdue-tint p-3 text-overdue-ink">
          {t("errors.generic")}
        </p>
      )}
    </OnboardingFrame>
  );
}
