import "server-only";
import { timingSafeEqual } from "node:crypto";
import { env } from "../env";
import { AppError } from "./errors";

/** Cron endpoints: `Authorization: Bearer <CRON_SECRET>`, compared in constant time. */
export function assertCron(request: Request): void {
  const secret = env().CRON_SECRET;
  if (!secret) throw new AppError("not_found");
  const header = request.headers.get("authorization") ?? "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const want = Buffer.from(secret);
  if (given.length !== want.length || !timingSafeEqual(given, want)) throw new AppError("not_found");
}
