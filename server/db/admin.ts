import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "../env";
import { AppError } from "../http/errors";
import type { Database } from "./database.types";
import type { Db } from "./user-client";

/**
 * The service-role client. It bypasses RLS, so ESLint only lets ingestion,
 * Vault, account, rate-limit/idempotency, dev-login and cron/webhook code import
 * it (eslint.config.mjs, PRD §12.3).
 */
let admin: Db | null = null;

export function adminDb(): Db {
  if (admin) return admin;
  const e = env();
  if (!e.SUPABASE_SECRET_KEY) {
    throw new AppError("maintenance", "Server is missing SUPABASE_SECRET_KEY");
  }
  admin = createClient<Database>(e.SUPABASE_URL, e.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return admin;
}

export function hasAdminKey(): boolean {
  return Boolean(env().SUPABASE_SECRET_KEY);
}
