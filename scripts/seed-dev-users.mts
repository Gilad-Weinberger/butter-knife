/**
 * S10: creates the fake dev accounts (noa, amit, admin @dev.cfpp.local) used by
 * /api/auth/dev-login. Idempotent: existing users get their password reset.
 * Removed by supabase/scripts/cleanup-dev-data.sql (S14). Run: npx tsx scripts/seed-dev-users.mts
 */
import { createClient } from "@supabase/supabase-js";

process.loadEnvFile(".env.local");
const url = process.env.SUPABASE_URL!;
const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
const password = process.env.DEV_LOGIN_PASSWORD;
if (!url || !key || !password) throw new Error("Need SUPABASE_URL, SUPABASE_SECRET_KEY and DEV_LOGIN_PASSWORD in .env.local");

const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

const USERS = [
  { email: "noa@dev.cfpp.local", name: "Noa (dev)", admin: false },
  { email: "amit@dev.cfpp.local", name: "Amit (dev)", admin: false },
  { email: "admin@dev.cfpp.local", name: "Admin (dev)", admin: true },
];

const { data: list, error: listErr } = await db.auth.admin.listUsers({ perPage: 200 });
if (listErr) throw listErr;

for (const u of USERS) {
  const existing = list.users.find((x) => x.email === u.email);
  let id: string;
  if (existing) {
    const { error } = await db.auth.admin.updateUserById(existing.id, { password });
    if (error) throw error;
    id = existing.id;
    console.log(`updated ${u.email}`);
  } else {
    const { data, error } = await db.auth.admin.createUser({
      email: u.email,
      password,
      email_confirm: true,
      user_metadata: { full_name: u.name, dev: true },
    });
    if (error) throw error;
    id = data.user.id;
    console.log(`created ${u.email}`);
  }
  if (u.admin) {
    const { error } = await db.from("profiles").update({ role: "admin" }).eq("id", id);
    if (error) throw error;
  }
}
