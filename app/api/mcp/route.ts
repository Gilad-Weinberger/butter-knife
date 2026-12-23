import { createMcpHandler } from "@modelcontextprotocol/server";
import type { AppSession } from "@/server/auth/session";
import { AppError } from "@/server/http/errors";
import { readJsonCapped } from "@/server/http/body";
import { enforceUserLimits } from "@/server/http/rate-limit";
import { route } from "@/server/http/route";
import { MAX_BODY_BYTES, REQUEST_LIMITS } from "@/server/mcp/limits";
import { buildServer } from "@/server/mcp/server";
import { getConfig } from "@/server/services/config.service";

/**
 * /api/mcp: what Claude connects to (docs/mcp.md). Stateless: every request brings the
 * student's app token and gets its own server object. GET and DELETE answer 405.
 */
const handle = route({ bearer: true, maxBytes: MAX_BODY_BYTES }, async ({ request, session, log }) => {
  if ((await getConfig<unknown>("mcp_paused", false)) !== false) throw new AppError("maintenance");
  await enforceUserLimits(session.userId, REQUEST_LIMITS);

  let parsedBody: unknown;
  if (request.method === "POST") {
    parsedBody = await readJsonCapped(request, MAX_BODY_BYTES);
    // One message per request, so nothing can be packed past the limits.
    if (!parsedBody || typeof parsedBody !== "object" || Array.isArray(parsedBody)) throw new AppError("invalid_request", "Send one JSON-RPC message per request");
    // A long-lived stream for change events, which this server doesn't have.
    if ((parsedBody as { method?: unknown }).method === "subscriptions/listen") throw new AppError("invalid_request", "Subscriptions are not supported");
  }
  // route({ bearer: true }) resolves only app sessions.
  const ctx = { session: session as AppSession, log };
  const mcp = createMcpHandler(() => buildServer(ctx), {
    responseMode: "json",
    logger: {},
    onerror: (e) => log.warn("mcp.protocol_error", { error: e.name }),
  });
  return mcp.fetch(request, { parsedBody });
});

export { handle as DELETE, handle as GET, handle as POST };
