"use client";
import { useEffect, useRef } from "react";
import type { PluginId } from "@/shared/domain/plugins";
import { PluginDetail } from "./PluginDetail";
import { PluginList } from "./PluginList";

export const PLUGINS_HEADING_ID = "plugins-title";

/** Settings → Plugins: the list, or one plugin's page (`#plugins/moodle`). */
export function PluginsSection({ plugin }: { plugin: PluginId | null }) {
  // Moving between the list and a plugin replaces the content: take the focus along.
  const shown = useRef(plugin);
  useEffect(() => {
    if (shown.current === plugin) return;
    shown.current = plugin;
    document.getElementById(PLUGINS_HEADING_ID)?.focus();
  }, [plugin]);
  return (
    <section id="plugins" aria-labelledby={PLUGINS_HEADING_ID} className="grid gap-4">
      {plugin ? <PluginDetail key={plugin} id={plugin} headingId={PLUGINS_HEADING_ID} /> : <PluginList headingId={PLUGINS_HEADING_ID} />}
    </section>
  );
}
