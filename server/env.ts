import "server-only";
import { z } from "zod";

/**
 * Server environment, validated with Zod (PRD §12.5). Parsed lazily on first use
 * so `next build` can run without secrets; instrumentation.ts parses it at
 * server start so a misconfigured deployment fails immediately.
 * Supabase uses the new publishable/secret API keys (plan C3); the legacy
 * anon/service_role names are accepted as fallbacks.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  APP_ENV: z.enum(["development", "preview", "production", "test"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.url(),
  SUPABASE_URL: z.url(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20).optional(),
  CRON_SECRET: z.string().min(32).optional(),
  ALLOW_DEV_LOGIN: z.enum(["0", "1"]).default("0"),
  DEV_LOGIN_PASSWORD: z.string().min(16).optional(),
  SENTRY_DSN: z.string().optional(),
  /** PostHog project key (US cloud). Usage counts are off without it and ANALYTICS_ID_SECRET. */
  POSTHOG_KEY: z.string().optional(),
  ANALYTICS_ID_SECRET: z.string().min(32).optional(),
  /** Locks students' Moodle keys before they go to Vault (docs/adr/0008). Without it, nobody can connect Moodle's submitted tracking. */
  MOODLE_KEY_SECRET: z.string().trim().min(32).optional(),
  /** Only while the secret is being replaced: still opens what the old one locked. */
  MOODLE_KEY_SECRET_PREVIOUS: z.string().trim().min(32).optional(),
});

export type Env = z.infer<typeof EnvSchema>;

let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const raw = {
    ...process.env,
    SUPABASE_PUBLISHABLE_KEY: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY,
    SUPABASE_SECRET_KEY: process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || undefined,
    CRON_SECRET: process.env.CRON_SECRET || undefined,
    DEV_LOGIN_PASSWORD: process.env.DEV_LOGIN_PASSWORD || undefined,
    POSTHOG_KEY: process.env.POSTHOG_KEY || undefined,
    ANALYTICS_ID_SECRET: process.env.ANALYTICS_ID_SECRET || undefined,
    MOODLE_KEY_SECRET: process.env.MOODLE_KEY_SECRET || undefined,
    MOODLE_KEY_SECRET_PREVIOUS: process.env.MOODLE_KEY_SECRET_PREVIOUS || undefined,
  };
  const parsed = EnvSchema.safeParse(raw);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${fields}. See .env.example.`);
  }
  if (parsed.data.APP_ENV === "production" && parsed.data.ALLOW_DEV_LOGIN === "1") {
    throw new Error("ALLOW_DEV_LOGIN must never be enabled in production.");
  }
  cached = parsed.data;
  return cached;
}

export function appOrigin(): string {
  return new URL(env().NEXT_PUBLIC_APP_URL).origin;
}

export function isDev(): boolean {
  return env().NODE_ENV === "development" && env().APP_ENV === "development";
}

export function devLoginEnabled(): boolean {
  const e = env();
  return e.NODE_ENV === "development" && e.ALLOW_DEV_LOGIN === "1" && Boolean(e.DEV_LOGIN_PASSWORD);
}
