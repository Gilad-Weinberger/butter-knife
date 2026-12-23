/**
 * Which connected apps a student may approve. Any app can register itself with the sign-in
 * server under any name, so the name proves nothing: only where the approval is sent does.
 */
const CLAUDE_CALLBACK = "https://claude.ai/api/mcp/auth_callback";
const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

export type RedirectKind = "claude" | "local";

/** Claude itself, or an app on the student's own computer (Claude Code listens on a local port). Null: refuse. */
export function redirectKind(uri: string): RedirectKind | null {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return null;
  }
  if (u.username || u.password || u.hash) return null;
  if (u.origin + u.pathname === CLAUDE_CALLBACK) return "claude";
  return u.protocol === "http:" && LOCAL_HOSTS.includes(u.hostname) && u.pathname === "/callback" ? "local" : null;
}
