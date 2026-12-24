import "server-only";
import { randomUUID } from "node:crypto";
import { IMAGE_MAX_BYTES, IMAGE_MAX_SIDE, type UploadedImage } from "@/shared/contracts/feedback";
import type { Session } from "../auth/session";
import { adminDb } from "../db/admin";
import { AppError, fromDbError, notFound } from "../http/errors";
import { imageInfo } from "../http/image-type";
import { logger } from "../observability/logger";

/**
 * Pictures on feature requests and bug reports. The bucket is private and has no policies, so this
 * file is the only way in or out. Service role: every function checks who is asking.
 */

const BUCKET = "feedback-images";
/** Uploaded and not sent with anything yet. The oldest goes when an eleventh arrives. */
const MAX_LOOSE = 10;
const LOOSE_HOURS = 24;
const EXTENSION = { "image/webp": "webp", "image/jpeg": "jpg", "image/png": "png" } as const;

export interface StoredImage {
  id: string;
  path: string;
}

export async function saveImage(session: Session, bytes: Buffer): Promise<UploadedImage> {
  if (bytes.length > IMAGE_MAX_BYTES) throw new AppError("payload_too_large");
  const info = imageInfo(bytes);
  if (!info) throw new AppError("unsupported_media_type");
  if (info.width > IMAGE_MAX_SIDE || info.height > IMAGE_MAX_SIDE) throw new AppError("validation_failed", "The picture is too large");

  const db = adminDb();
  const loose = await db
    .from("feedback_images")
    .select("id, path")
    .eq("owner_id", session.userId)
    .is("request_id", null)
    .is("bug_id", null)
    .order("created_at", { ascending: false })
    .range(MAX_LOOSE - 1, MAX_LOOSE + 40);
  if (loose.error) throw fromDbError(loose.error, "Picture");
  await purgeImages(loose.data);

  // The row first: a file without one could never be found again. A row without a file is cleaned up daily.
  const path = `${randomUUID()}.${EXTENSION[info.mime]}`;
  const row = await db
    .from("feedback_images")
    .insert({ owner_id: session.userId, path, mime: info.mime, bytes: bytes.length, width: info.width, height: info.height })
    .select("id")
    .single();
  if (row.error) throw fromDbError(row.error, "Picture");
  const { error } = await db.storage.from(BUCKET).upload(path, bytes, { contentType: info.mime });
  if (error) {
    logger.error("images.upload_failed", { error: error.name });
    await db.from("feedback_images").delete().eq("id", row.data.id);
    throw new AppError("upstream_error");
  }
  return { id: row.data.id, width: info.width, height: info.height };
}

/** Its owner, admins, or anyone signed in once it's on a published request. Pictures of bugs stay with the first two. */
export function maySeeImage(image: { ownerId: string | null; requestStatus: string | null }, viewer: { userId: string; admin: boolean }): boolean {
  if (image.ownerId === viewer.userId || viewer.admin) return true;
  return image.requestStatus !== null && image.requestStatus !== "pending" && image.requestStatus !== "hidden";
}

export async function readImage(session: Session, id: string): Promise<{ body: Blob; mime: string }> {
  const db = adminDb();
  const [image, me] = await Promise.all([
    db.from("feedback_images").select("owner_id, path, mime, feature_requests(status)").eq("id", id).maybeSingle(),
    db.from("profiles").select("role").eq("id", session.userId).maybeSingle(),
  ]);
  if (image.error) throw fromDbError(image.error, "Picture");
  if (me.error) throw fromDbError(me.error, "Picture");
  if (!image.data) throw notFound("Picture");
  const seen = { ownerId: image.data.owner_id, requestStatus: image.data.feature_requests?.status ?? null };
  if (!maySeeImage(seen, { userId: session.userId, admin: me.data?.role === "admin" })) throw notFound("Picture");
  const body = await loadFile(image.data.path);
  if (!body) throw notFound("Picture");
  return { body, mime: image.data.mime };
}

async function loadFile(path: string): Promise<Blob | null> {
  const { data, error } = await adminDb().storage.from(BUCKET).download(path);
  if (error) logger.warn("images.download_failed", { error: error.name });
  return data;
}

/** The files on a request or a bug report, or all of a student's: read before deleting them. */
export async function imagesOf(owner: string, on: { requestId: string } | { bugId: string } | "all"): Promise<StoredImage[]> {
  let q = adminDb().from("feedback_images").select("id, path").eq("owner_id", owner);
  if (on !== "all") q = "requestId" in on ? q.eq("request_id", on.requestId) : q.eq("bug_id", on.bugId);
  const { data, error } = await q;
  if (error) throw fromDbError(error, "Picture");
  return data;
}

/** For the account export. A file that can't be read is left out. */
export async function exportImages(owner: string): Promise<Array<{ name: string; bytes: Uint8Array }>> {
  const out: Array<{ name: string; bytes: Uint8Array }> = [];
  for (const i of await imagesOf(owner, "all")) {
    const file = await loadFile(i.path);
    if (file) out.push({ name: i.path, bytes: new Uint8Array(await file.arrayBuffer()) });
  }
  return out;
}

/** Deletes the files, then their rows. Never throws: what fails stays unattached, and the daily cleanup tries again. */
export async function purgeImages(images: readonly StoredImage[]): Promise<number> {
  if (images.length === 0) return 0;
  const db = adminDb();
  const files = await db.storage.from(BUCKET).remove(images.map((i) => i.path));
  if (files.error) {
    logger.error("images.purge_failed", { error: files.error.name, count: images.length });
    return 0;
  }
  const rows = await db.from("feedback_images").delete().in("id", images.map((i) => i.id));
  if (rows.error) logger.error("images.purge_rows_failed", { code: rows.error.code });
  return images.length;
}

/** Daily: pictures that were never sent, or whose request, report or student is gone. */
export async function purgeLooseImages(now = Date.now()): Promise<number> {
  const { data, error } = await adminDb()
    .from("feedback_images")
    .select("id, path")
    .is("request_id", null)
    .is("bug_id", null)
    .lt("created_at", new Date(now - LOOSE_HOURS * 3_600_000).toISOString())
    .limit(500);
  if (error) throw fromDbError(error, "Picture");
  let done = 0;
  for (let at = 0; at < data.length; at += 100) done += await purgeImages(data.slice(at, at + 100));
  return done;
}
