"use client";
import { useEffect, useRef } from "react";
import { useActiveSemester, useFeeds, useMe } from "@/lib/api-client/queries";
import { CLAUDE_PLUGIN, visiblePlugins, type PluginTab, type SettingsPluginId } from "@/shared/domain/plugins";
import { ClaudePlugin } from "./ClaudePlugin";
import { PluginDetail } from "./PluginDetail";
import { PluginList } from "./PluginList";

export const PLUGINS_HEADING_ID = "plugins-title";

/** Settings → Plugins: the list (`#plugins/mcp` is its MCP side), or one plugin's page (`#plugins/moodle`). */
export function PluginsSection({ plugin: asked, tab }: { plugin: SettingsPluginId | null; tab: PluginTab }) {
  const me = useMe();
  const feeds = useFeeds();
  const semester = useActiveSemester();
  // A link to a plugin this student isn't offered (grades.cs outside Computer Science) shows the list.
  const hidden = asked !== null && asked !== CLAUDE_PLUGIN && me.data && feeds.data && !visiblePlugins(me.data.faculties, feeds.data, semester).includes(asked);
  const plugin = hidden ? null : asked;
  // Moving between the list and a plugin replaces the content: take the focus along.
  const shown = useRef(plugin);
  useEffect(() => {
    if (shown.current === plugin) return;
    shown.current = plugin;
    document.getElementById(PLUGINS_HEADING_ID)?.focus();
  }, [plugin]);
  return (
    <section id="plugins" aria-labelledby={PLUGINS_HEADING_ID} className="grid gap-4">
      {plugin === CLAUDE_PLUGIN ? <ClaudePlugin headingId={PLUGINS_HEADING_ID} /> : plugin ? <PluginDetail key={plugin} id={plugin} headingId={PLUGINS_HEADING_ID} /> : <PluginList headingId={PLUGINS_HEADING_ID} tab={tab} />}
    </section>
  );
}
