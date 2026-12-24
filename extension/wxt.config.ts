import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "wxt";
import { FIXTURE_ORIGIN, MANIFEST_KEY, appOrigins, toMatchPattern } from "./lib/config";
import { GRADESCOPE_ORIGIN } from "./lib/gradescope";
import { GRADESCOPE_ENABLED } from "../shared/gradescope-switch";

/**
 * Butterknife companion extension (docs/adr/0004). Three builds:
 * - `--mode development` (npm run build:dev): loaded unpacked on your own machine. Fixed ID
 *   (manifest key), talks to the local dev servers and the fixture Moodle.
 * - `--mode store` (npm run zip:store): the Chrome Web Store upload. No `key` (the store
 *   assigns the ID and refuses one), talks only to WXT_BUTTERKNIFE_ORIGINS, which is required.
 * - default production (npm run build): unpacked, fixed ID, WXT_BUTTERKNIFE_ORIGINS or the dev servers.
 * WXT_BUTTERKNIFE_ORIGINS comes from the environment or from `.env.<mode>` in this folder.
 */
function envFor(mode: string, name: string): string | undefined {
  if (process.env[name]) return process.env[name];
  const file = new URL(`./.env.${mode}`, import.meta.url);
  if (!existsSync(file)) return undefined;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?\s*(#.*)?$/.exec(line);
    if (m?.[1] === name) return m[2]!.trim();
  }
  return undefined;
}

function settings(mode: string) {
  const raw = envFor(mode, "WXT_BUTTERKNIFE_ORIGINS");
  if (mode === "store" && !raw) {
    throw new Error("The store build needs WXT_BUTTERKNIFE_ORIGINS (the deployed app origin), in the environment or in extension/.env.store.");
  }
  const origins = appOrigins(raw);
  if (mode === "store" && origins.some((o) => !o.startsWith("https://"))) {
    throw new Error("The store build only talks to https origins. Check WXT_BUTTERKNIFE_ORIGINS.");
  }
  return { origins, dev: mode === "development", store: mode === "store" };
}

export default defineConfig({
  manifest: ({ mode }) => {
    const { origins, dev, store } = settings(mode);
    const moodleHosts = ["https://*.technion.ac.il/*", ...(dev ? [toMatchPattern(FIXTURE_ORIGIN)] : [])];
    return {
      name: "ButterKnife",
      description: `Connects CheeseFork, Moodle, WeBWorK${GRADESCOPE_ENABLED ? ", grades.cs and Gradescope" : " and grades.cs"} to ButterKnife for you, so you never copy a link by hand.`,
      ...(store ? {} : { key: MANIFEST_KEY }),
      // Without an action, Chrome treats the toolbar button as disabled and draws the icon in gray.
      action: { default_title: "ButterKnife" },
      permissions: ["webRequest", "storage"],
      // Moodle/WebWork for the walk and the student's own Gradescope pages (only while it is switched on). The app itself only needs externally_connectable.
      host_permissions: [...new Set([...moodleHosts, ...(GRADESCOPE_ENABLED ? [toMatchPattern(GRADESCOPE_ORIGIN)] : [])])],
      externally_connectable: { matches: [...new Set(origins.map(toMatchPattern))] },
    };
  },
  hooks: {
    // Development only: the page scripts also run on the fixture's GR++ (/grpp/…) and CheeseFork pages.
    "build:manifestGenerated": (wxt, manifest) => {
      if (wxt.config.mode !== "development") return;
      for (const cs of manifest.content_scripts ?? []) {
        if (cs.matches?.some((m) => m.startsWith("https://grades.cs.technion.ac.il/"))) cs.matches.push("http://localhost/grpp/*");
        if (cs.matches?.some((m) => m.startsWith("https://cheesefork.cf/"))) cs.matches.push("http://localhost/cheesefork*");
      }
    },
  },
  vite: (env) => ({
    define: {
      __BUTTERKNIFE_ORIGINS__: JSON.stringify(settings(env.mode).origins),
      __BUTTERKNIFE_ALLOW_FIXTURE__: JSON.stringify(env.mode === "development"),
      __BUTTERKNIFE_GRADESCOPE_FIXTURE__: JSON.stringify(env.mode === "development" && envFor(env.mode, "WXT_GRADESCOPE_FIXTURE") === "1" ? FIXTURE_ORIGIN : ""),
      __BUTTERKNIFE_CHEESEFORK_FIXTURE__: JSON.stringify(env.mode === "development" && envFor(env.mode, "WXT_CHEESEFORK_FIXTURE") === "1"),
    },
  }),
});
