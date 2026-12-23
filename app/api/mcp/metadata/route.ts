import { appOrigin, env } from "@/server/env";
import { route } from "@/server/http/route";

/**
 * GET /api/mcp/metadata: where Claude should sign the student in (RFC 9728). Public and the
 * same for everyone. It lives under /api because proxy.ts localizes every other path.
 */
export const GET = route({ auth: false }, async () =>
  Response.json(
    {
      resource: `${appOrigin()}/api/mcp`,
      resource_name: "Cheesefork++",
      authorization_servers: [`${env().SUPABASE_URL}/auth/v1`],
      scopes_supported: ["email"],
      bearer_methods_supported: ["header"],
    },
    { headers: { "cache-control": "public, max-age=300" } },
  ),
);
