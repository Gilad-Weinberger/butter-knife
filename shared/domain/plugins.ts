/**
 * Settings → Plugins: the sites a student can connect. A plugin groups one or more feeds
 * (the API and database keep the word "feed"). Pure, so the list, the detail page and the
 * sidebar agree on what is connected and what needs fixing.
 */
export const PLUGIN_IDS = ["moodle", "cheesefork", "grpp", "webwork", "gradescope"] as const;
export type PluginId = (typeof PLUGIN_IDS)[number];

type FeedKind = "moodle" | "grpp" | "cheesefork" | "ics" | "extension" | "moodle_ws" | "gradescope";
type FeedStatus = "ok" | "degraded" | "broken" | "expired" | "disabled";
interface FeedLike {
  kind: FeedKind;
  semester: string | null;
  status: FeedStatus;
}

export const PLUGIN_FEED_KINDS: Record<PluginId, readonly FeedKind[]> = {
  moodle: ["moodle", "moodle_ws"],
  cheesefork: ["cheesefork"],
  grpp: ["grpp"],
  webwork: ["extension"],
  gradescope: ["gradescope"],
};

export type PluginState = "available" | "ok" | "attention" | "broken";

/** The feed stopped and only a new link or sign-in brings it back. */
export function needsReconnect(status: FeedStatus): boolean {
  return status === "broken" || status === "expired";
}

export function pluginFeeds<F extends FeedLike>(id: PluginId, feeds: readonly F[], semester: string | null): F[] {
  return feeds.filter((f) => f.semester === semester && PLUGIN_FEED_KINDS[id].includes(f.kind));
}

/** The plugin's state this semester: its worst feed wins; no feeds means it can be connected. */
export function pluginState(id: PluginId, feeds: readonly FeedLike[], semester: string | null): PluginState {
  const own = pluginFeeds(id, feeds, semester);
  if (own.length === 0) return "available";
  if (own.some((f) => needsReconnect(f.status))) return "broken";
  return own.every((f) => f.status === "ok") ? "ok" : "attention";
}

/** The plugin a feed belongs to this semester, or null (another semester, or a generic calendar). */
export function pluginOfFeed(feed: FeedLike, semester: string | null): PluginId | null {
  if (feed.semester !== semester) return null;
  return PLUGIN_IDS.find((id) => PLUGIN_FEED_KINDS[id].includes(feed.kind)) ?? null;
}

/** Where "Fix it" goes: the one plugin with a problem, else the list. */
export function fixHref(badFeeds: readonly FeedLike[], semester: string | null): string {
  const ids = new Set(badFeeds.map((f) => pluginOfFeed(f, semester)));
  const [only] = ids;
  return ids.size === 1 && only ? `/app/settings#plugins/${only}` : "/app/settings#plugins";
}

export const SETTINGS_SECTIONS = ["account", "plugins", "courses", "privacy"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];

/** The section (and plugin) in the settings URL hash. #feeds and #status are the old sections. */
export function parseSettingsHash(hash: string): { section: SettingsSection; plugin: PluginId | null } {
  const [head = "", sub = ""] = hash.replace(/^#/, "").split("/");
  if (head === "feeds") return { section: "plugins", plugin: null };
  if (head === "status") return { section: "plugins", plugin: "moodle" };
  const section = SETTINGS_SECTIONS.find((s) => s === head) ?? "account";
  return { section, plugin: section === "plugins" ? (PLUGIN_IDS.find((p) => p === sub) ?? null) : null };
}
