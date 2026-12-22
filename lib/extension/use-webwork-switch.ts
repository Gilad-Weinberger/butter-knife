"use client";
import { useMe, usePatchMe } from "@/lib/api-client/queries";

/**
 * WeBWorK's off switch. Its feed is refilled by the extension's own schedule, so deleting the
 * feed isn't enough: while the pref is set, the server hands out no activities and stores no sets.
 */
export function useWebworkSwitch(): { off: boolean; setOff: (off: boolean) => Promise<void> } {
  const me = useMe();
  const patch = usePatchMe();
  const off = me.data?.prefs.disabledPlugins?.includes("webwork") ?? false;
  return {
    off,
    setOff: async (next) => {
      if (next !== off) await patch.mutateAsync({ prefs: { disabledPlugins: next ? ["webwork"] : [] } });
    },
  };
}
