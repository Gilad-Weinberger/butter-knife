import { z } from "zod";

/** A connected app asking for access: what the approval page shows, or where to go when it was approved before. */
export const OauthRequestSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("consent"),
    /** The name the app gave itself. Not verified. */
    appName: z.string(),
    /** Where the approval goes. This is checked. */
    redirectHost: z.string(),
    /** An app on this computer (Claude Code) and not claude.ai. */
    local: z.boolean(),
    email: z.string().nullable(),
  }),
  z.object({ kind: z.literal("redirect"), redirectUrl: z.string() }),
]);
export type OauthRequest = z.infer<typeof OauthRequestSchema>;

export const OauthDecisionBody = z.object({ approve: z.boolean() }).strict();
export const OauthDecisionSchema = z.object({ redirectUrl: z.string() });
export type OauthDecision = z.infer<typeof OauthDecisionSchema>;

export const OauthGrantSchema = z.object({ clientId: z.uuid(), appName: z.string(), grantedAt: z.string() });
export type OauthGrant = z.infer<typeof OauthGrantSchema>;
