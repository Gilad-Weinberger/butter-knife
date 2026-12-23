import "server-only";
import { Uuid } from "@/shared/contracts/common";
import { notFound } from "./errors";

/** A path id. A malformed one is a 404, like one that doesn't exist. */
export function idParam(id: string, what: string): string {
  const r = Uuid.safeParse(id);
  if (!r.success) throw notFound(what);
  return r.data;
}

/** The same for a numeric id. */
export function intIdParam(id: string, what: string): number {
  const n = /^[1-9]\d{0,15}$/.test(id) ? Number(id) : NaN;
  if (!Number.isSafeInteger(n)) throw notFound(what);
  return n;
}
