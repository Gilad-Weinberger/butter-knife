"use client";
import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { MeSchema, type Me } from "@/shared/contracts/me";
import { toastError } from "@/lib/stores/toast";
import { applyTheme, storedTheme, type Theme } from "@/lib/theme";
import { api } from "./fetcher";
import { qk, useMe } from "./queries";

const KEY = ["set-theme"];
/** The last theme known to be in the profile: where failed saves go back to. */
let confirmed: Theme = "system";

/** Changes the theme at once and saves it to the profile. Quick clicks are saved in order, so the last one wins. */
export function useSetTheme() {
  const t = useTranslations("settings");
  const qc = useQueryClient();
  const isLast = () => qc.isMutating({ mutationKey: KEY }) === 1;
  const setCached = (theme: Theme) => qc.setQueryData<Me>(qk.me, (me) => me && { ...me, theme });
  const save = useMutation({
    mutationKey: KEY,
    scope: { id: "set-theme" },
    mutationFn: (theme: Theme) => api<Me>("/api/v1/me", MeSchema, { method: "PATCH", body: { theme } }),
    onSuccess: (_me, theme) => {
      confirmed = theme;
    },
    onError: () => {
      toastError(t("saveFailed"));
      if (!isLast()) return;
      applyTheme(confirmed);
      setCached(confirmed);
    },
    // The last save settles it: the profile, as the server has it, decides (useThemeSync paints it).
    onSettled: () => {
      if (isLast()) return qc.invalidateQueries({ queryKey: qk.me });
    },
  });
  return async (theme: Theme) => {
    if (qc.isMutating({ mutationKey: KEY }) === 0) confirmed = qc.getQueryData<Me>(qk.me)?.theme ?? storedTheme();
    applyTheme(theme);
    save.mutate(theme);
    // A profile read already on its way would bring the old theme back.
    await qc.cancelQueries({ queryKey: qk.me });
    setCached(theme);
  };
}

/** The profile's theme rules on every device: applied when it loads or changes, but never over a choice still being saved. */
export function useThemeSync() {
  const theme = useMe().data?.theme;
  const saving = useIsMutating({ mutationKey: KEY }) > 0;
  useEffect(() => {
    if (theme && !saving) applyTheme(theme);
  }, [theme, saving]);
}
