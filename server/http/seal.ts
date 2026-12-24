import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { AppError } from "./errors";

/** Signs with a key of its own per purpose, so something made for one place is worthless in another. */
export function signFor(purpose: string, payload: string): string {
  const secret = env().SUPABASE_SECRET_KEY;
  if (!secret) throw new AppError("maintenance", "Signing isn't configured");
  // Keeps the old "cfpp" prefix on purpose: changing it would make everything already sealed unreadable.
  const key = createHash("sha256").update(`cfpp:${purpose}:${secret}`).digest();
  return createHmac("sha256", key).update(payload).digest("base64url");
}

/** Data handed to the browser and taken back. Readable by it, but not changeable. */
export function seal(purpose: string, value: unknown): string {
  const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${payload}.${signFor(purpose, payload)}`;
}

/** Null unless we made it, for this purpose, unchanged. */
export function unseal(purpose: string, sealed: string): unknown {
  const [payload, mac, extra] = sealed.split(".");
  if (!payload || !mac || extra !== undefined) return null;
  const expected = Buffer.from(signFor(purpose, payload));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}
