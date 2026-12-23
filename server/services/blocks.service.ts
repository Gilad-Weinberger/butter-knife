import "server-only";
import type { z } from "zod";
import type { CreateBlockBody, PatchBlockBody, WorkBlock } from "@/shared/contracts/planning";
import { MINUTE, snapTo15 } from "@/shared/domain/time";
import type { Session } from "../auth/session";
import type { Database } from "../db/database.types";
import { AppError, fromDbError, notFound } from "../http/errors";
import { track } from "../observability/analytics";
import { assertVisible } from "./planning.service";

type BlockRow = Database["public"]["Tables"]["work_blocks"]["Row"];
const MIN_MINUTES = 15;
const MAX_MINUTES = 8 * 60;

export function toBlock(b: BlockRow): WorkBlock {
  return { id: b.id, assignmentId: b.assignment_id, taskId: b.task_id, startsAt: b.starts_at, endsAt: b.ends_at, note: b.note, done: b.done };
}

/** Snaps both ends to 15 minutes and enforces 15 min – 8 h (FR-PLAN). */
export function normalizeRange(startsAt: string, endsAt: string): { starts: string; ends: string } {
  const s = snapTo15(new Date(startsAt));
  const e = snapTo15(new Date(endsAt));
  const minutes = (e.getTime() - s.getTime()) / MINUTE;
  if (minutes < MIN_MINUTES || minutes > MAX_MINUTES) {
    throw new AppError("validation_failed", "A work block is 15 minutes to 8 hours", { fieldErrors: { endsAt: ["duration"] } });
  }
  return { starts: s.toISOString(), ends: e.toISOString() };
}

export async function createBlock(session: Session, body: z.infer<typeof CreateBlockBody>): Promise<WorkBlock> {
  const ref = body.assignmentId ? ({ kind: "assignment", id: body.assignmentId } as const) : ({ kind: "task", id: body.taskId! } as const);
  await assertVisible(session, ref);
  const { starts, ends } = normalizeRange(body.startsAt, body.endsAt);
  const { data, error } = await session.db
    .from("work_blocks")
    .insert({
      user_id: session.userId,
      assignment_id: body.assignmentId ?? null,
      task_id: body.taskId ?? null,
      starts_at: starts,
      ends_at: ends,
      note: body.note ?? null,
    })
    .select("*")
    .single();
  if (error) throw fromDbError(error, "Work block");
  track(session, "assignment_scheduled", { kind: ref.kind, hours: (Date.parse(ends) - Date.parse(starts)) / (60 * MINUTE) });
  return toBlock(data);
}

async function own(session: Session, id: string): Promise<BlockRow> {
  const { data, error } = await session.db.from("work_blocks").select("*").eq("id", id).eq("user_id", session.userId).maybeSingle();
  if (error) throw fromDbError(error, "Work block");
  if (!data) throw notFound("Work block");
  return data;
}

/** One round trip when the patch is self-contained; a one-sided range needs the stored other end first. */
export async function patchBlock(session: Session, id: string, body: z.infer<typeof PatchBlockBody>): Promise<WorkBlock> {
  const update: Database["public"]["Tables"]["work_blocks"]["Update"] = {};
  const hasStart = body.startsAt !== undefined;
  const hasEnd = body.endsAt !== undefined;
  if (hasStart || hasEnd) {
    const current = hasStart && hasEnd ? null : await own(session, id);
    const { starts, ends } = normalizeRange(body.startsAt ?? current!.starts_at, body.endsAt ?? current!.ends_at);
    update.starts_at = starts;
    update.ends_at = ends;
  }
  if (body.note !== undefined) update.note = body.note;
  if (body.done !== undefined) update.done = body.done;
  // Scoped to the owner: a block that is missing or someone else's matches no row.
  const { data, error } = await session.db.from("work_blocks").update(update).eq("id", id).eq("user_id", session.userId).select("*").maybeSingle();
  if (error) throw fromDbError(error, "Work block");
  if (!data) throw notFound("Work block");
  const change = hasStart || hasEnd ? "time" : body.done !== undefined ? (body.done ? "done" : "undone") : body.note !== undefined ? "note" : null;
  if (change) track(session, "work_block_updated", { change });
  return toBlock(data);
}

export async function deleteBlock(session: Session, id: string): Promise<void> {
  const { data, error } = await session.db.from("work_blocks").delete().eq("id", id).eq("user_id", session.userId).select("id");
  if (error) throw fromDbError(error, "Work block");
  if (!data?.length) throw notFound("Work block");
  track(session, "work_block_deleted", {});
}
