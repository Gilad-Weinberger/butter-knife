import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../env";
import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

const AUTH_OPTIONS = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
} as const;

/**
 * A Supabase client bound to one user's access token: requests run as the
 * "authenticated" role with auth.uid() set, so Postgres RLS applies on top of
 * the API layer's own checks (defense in depth, PRD §10.5).
 */
export function createUserClient(accessToken: string): Db {
  const e = env();
  return createClient<Database>(e.SUPABASE_URL, e.SUPABASE_PUBLISHABLE_KEY, {
    auth: AUTH_OPTIONS,
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    db: { schema: "public" },
  });
}

/** An unauthenticated client used only for Supabase Auth calls (login, refresh). */
export function createAuthClient(storage?: AuthStorage): Db {
  const e = env();
  return createClient<Database>(e.SUPABASE_URL, e.SUPABASE_PUBLISHABLE_KEY, {
    auth: storage
      ? { ...AUTH_OPTIONS, flowType: "pkce", persistSession: true, storage, storageKey: "cfpp" }
      : { ...AUTH_OPTIONS, flowType: "pkce" },
  });
}

export interface AuthStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** In-memory storage whose contents we persist in one HttpOnly cookie (PKCE). */
export class MemoryStorage implements AuthStorage {
  private readonly map: Map<string, string>;

  constructor(initial: Record<string, string> = {}) {
    this.map = new Map(Object.entries(initial));
  }

  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }

  removeItem(key: string): void {
    this.map.delete(key);
  }

  /** Only the PKCE entries, never the session itself. */
  pkceEntries(): Record<string, string> {
    return Object.fromEntries([...this.map].filter(([k]) => k.endsWith("-code-verifier")));
  }
}
