import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { WORK_STATUSES } from "@/shared/domain/status";
import { AppError, isAppError } from "../../http/errors";
import { createBlock, patchBlock } from "../../services/blocks.service";
import { createTask, getNotes, patchState, patchTask, putNotes } from "../../services/planning.service";
import { appendToNotes, cleanText, DateOrTimeInput, TimeInput, toInstant } from "../format";
import { MAX_NOTE_CHARS } from "../limits";
import type { ToolContext } from "../run-tool";
import { addTool, blockView, itemView, Ref } from "./shared";

/** The same rules as shared/contracts/planning.ts, minus anything that clears or hides. */
const Title = z.string().trim().min(1).max(200);
const Hours = z.number().min(0.5).max(100).describe("Hours of work, in half hours");
const Due = DateOrTimeInput.describe("Israel time. A date alone means 23:59 that day");
const BlockNote = z.string().max(500);

const iso = (value: string) => toInstant(value).toISOString();
const due = (value: string | null | undefined) => (value ? toInstant(value, "end").toISOString() : value);
const hasChange = (b: object) => Object.values(b).some((v) => v !== undefined);

function title(value: string): string {
  const clean = cleanText(value).replace(/\s+/g, " ").trim();
  if (!clean) throw new AppError("validation_failed", "The title is empty");
  return clean;
}

export function addWriteTools(server: McpServer, ctx: ToolContext): void {
  const { session } = ctx;

  addTool(
    server,
    ctx,
    {
      name: "update_progress",
      title: "Update status, progress or estimate",
      description:
        "Changes the status, progress (0-100) or hours estimate of one item. Status and progress follow each other: 100 means submitted. \"submitted\" is only a mark in Cheesefork++ and hands nothing in, so set it only when the student says they submitted. WeBWorK progress can't be changed here.",
      write: true,
      input: z.strictObject({ ...Ref, status: z.enum(WORK_STATUSES).optional(), progress: z.number().int().min(0).max(100).optional(), estimateHours: Hours.optional() }),
    },
    async ({ kind, id, ...patch }) => {
      if (!hasChange(patch)) throw new AppError("validation_failed", "Give a status, progress or estimateHours");
      const r = await patchState(session, { kind, id }, patch, null);
      return { status: r.status, progress: r.progress, estimateHours: r.estimateHours ?? undefined };
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "create_task",
      title: "Add a personal task",
      description: "Adds a personal task. It can't be deleted from here, so don't create one the student didn't ask for.",
      write: true,
      input: z.strictObject({ title: Title, courseId: z.uuid().optional().describe("From list_courses"), dueAt: Due.optional(), estimateHours: Hours.optional() }),
    },
    async (b) => itemView(await createTask(session, { ...b, title: title(b.title), dueAt: due(b.dueAt) })),
  );

  addTool(
    server,
    ctx,
    {
      name: "update_task",
      title: "Edit a personal task",
      description: "Changes a personal task's title, course, due date or estimate. Only for kind \"task\": assignments come from the course and can't be edited.",
      write: true,
      input: z.strictObject({
        id: Ref.id,
        title: Title.optional(),
        courseId: z.uuid().nullable().optional().describe("null: no course"),
        dueAt: Due.nullable().optional().describe("Israel time. A date alone means 23:59 that day. null: no due date"),
        estimateHours: Hours.optional(),
      }),
    },
    async ({ id, ...b }) => {
      if (!hasChange(b)) throw new AppError("validation_failed", "Give something to change");
      return itemView(await patchTask(session, id, { ...b, title: b.title === undefined ? undefined : title(b.title), dueAt: due(b.dueAt) }));
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "plan_work",
      title: "Plan a work block",
      description: "Books time in the student's calendar to work on one item: 15 minutes to 8 hours, rounded to 15 minutes. It can't be deleted from here. Check get_schedule or find_free_time first so it doesn't clash.",
      write: true,
      input: z.strictObject({ ...Ref, startsAt: TimeInput, endsAt: TimeInput, note: BlockNote.optional() }),
    },
    async (b) =>
      blockView(
        await createBlock(session, {
          ...(b.kind === "assignment" ? { assignmentId: b.id } : { taskId: b.id }),
          startsAt: iso(b.startsAt),
          endsAt: iso(b.endsAt),
          note: b.note === undefined ? undefined : cleanText(b.note),
        }),
      ),
  );

  addTool(
    server,
    ctx,
    {
      name: "update_work_block",
      title: "Move or edit a work block",
      description: "Moves, resizes, annotates or marks as done one planned work block. To move it, give both startsAt and endsAt.",
      write: true,
      input: z.strictObject({ id: z.uuid().describe("blockId from get_schedule"), startsAt: TimeInput.optional(), endsAt: TimeInput.optional(), note: BlockNote.optional(), done: z.boolean().optional() }),
    },
    async ({ id, ...b }) => {
      if (!hasChange(b)) throw new AppError("validation_failed", "Give something to change");
      return blockView(
        await patchBlock(session, id, {
          startsAt: b.startsAt === undefined ? undefined : iso(b.startsAt),
          endsAt: b.endsAt === undefined ? undefined : iso(b.endsAt),
          note: b.note === undefined ? undefined : cleanText(b.note),
          done: b.done,
        }),
      );
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "add_note",
      title: "Add to the notes",
      description: `Adds plain text (at most ${MAX_NOTE_CHARS} characters) to the end of an item's notes. What is already there stays.`,
      write: true,
      input: z.strictObject({ ...Ref, text: z.string().trim().min(1).max(MAX_NOTE_CHARS) }),
    },
    async ({ kind, id, text }) => {
      if (!cleanText(text).trim()) throw new AppError("validation_failed", "The note is empty");
      const append = async () => {
        const current = await getNotes(session, { kind, id });
        await putNotes(session, { kind, id }, appendToNotes(current.doc, text), current.version);
      };
      try {
        await append();
      } catch (e) {
        // The student was typing at that moment: read their version and add to it, once.
        if (!isAppError(e) || e.code !== "version_conflict") throw e;
        await append();
      }
      return { added: true };
    },
  );
}
