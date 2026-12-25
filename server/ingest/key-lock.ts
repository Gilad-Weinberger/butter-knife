import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "../env";

/**
 * The extra lock on students' Moodle keys (docs/adr/0008). A key is encrypted here before it goes to
 * Vault, with a secret the database never sees, so a leaked Supabase key alone can't open it.
 *
 * Stored form: bk1.<lock id>.<iv>.<data>.<tag>. The lock id says which secret was used; it isn't secret.
 */

const VERSION = "bk1";
const CIPHER = "aes-256-gcm";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type KeyLockReason = "no_secret" | "unknown_lock" | "damaged";

/** Our own problem, never the student's: it must not count as a failed connection. Never carries the value. */
export class KeyLockError extends Error {
  constructor(readonly reason: KeyLockReason) {
    super(`moodle key lock: ${reason}`);
    this.name = "KeyLockError";
  }
}

interface Lock {
  id: string;
  key: Buffer;
}

function lockFrom(secret: string): Lock {
  const derive = (label: string, bytes: number) => Buffer.from(hkdfSync("sha256", secret, "", `butterknife:moodle-key:${label}`, bytes));
  return { id: derive("id", 4).toString("hex"), key: derive("encrypt", 32) };
}

/** Ties a locked key to its student, so it won't open in someone else's row. */
const owner = (userId: string) => Buffer.from(`moodle_ws:${userId}`);

export function canLock(): boolean {
  return Boolean(env().MOODLE_KEY_SECRET);
}

export function lockKey(userId: string, plain: string): string {
  const secret = env().MOODLE_KEY_SECRET;
  if (!secret) throw new KeyLockError("no_secret");
  const { id, key } = lockFrom(secret);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(CIPHER, key, iv, { authTagLength: TAG_BYTES });
  cipher.setAAD(owner(userId));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, id, ...[iv, data, cipher.getAuthTag()].map((b) => b.toString("base64url"))].join(".");
}

export interface OpenedKey {
  plain: string;
  /** Saved before the lock existed, or with the previous secret: save it again. */
  stale: boolean;
}

export function openKey(userId: string, stored: string): OpenedKey {
  // Before the lock, the endpoint address itself was stored (http only for the local fixture).
  if (/^https?:\/\//.test(stored)) return { plain: stored, stale: true };
  const [version, id, ...rest] = stored.split(".");
  if (version !== VERSION || !id || rest.length !== 3) throw new KeyLockError("damaged");
  const { MOODLE_KEY_SECRET: current, MOODLE_KEY_SECRET_PREVIOUS: previous } = env();
  if (!current && !previous) throw new KeyLockError("no_secret");
  const secret = [current, previous].find((s) => s && lockFrom(s).id === id);
  if (!secret) throw new KeyLockError("unknown_lock");
  const [iv, data, tag] = rest.map((p) => Buffer.from(p, "base64url")) as [Buffer, Buffer, Buffer];
  if (iv.length !== IV_BYTES || tag.length !== TAG_BYTES) throw new KeyLockError("damaged");
  try {
    const decipher = createDecipheriv(CIPHER, lockFrom(secret).key, iv, { authTagLength: TAG_BYTES });
    decipher.setAAD(owner(userId));
    decipher.setAuthTag(tag);
    return { plain: Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8"), stale: secret !== current };
  } catch {
    throw new KeyLockError("damaged");
  }
}
