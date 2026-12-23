import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { CALENDAR_LAYERS } from "@/shared/contracts/planning";
import { WORK_STATUSES } from "@/shared/domain/status";
import { AppError } from "../../http/errors";
import { getCalendar } from "../../services/calendar.service";
import { listEnrollments } from "../../services/courses.service";
import { getItem, getNotes, listItems, suggestSlots } from "../../services/planning.service";
import { resolveSemester } from "../../services/semester-scope";
import { DateOrTimeInput, htmlToText, israelTime, notesToText, page, toInstant, truncate } from "../format";
import { MAX_DESCRIPTION_CHARS, MAX_NOTES_READ_CHARS, MAX_SCHEDULE_DAYS } from "../limits";
import type { ToolContext } from "../run-tool";
import { addTool, blockView, itemView, now, Offset, Ref } from "./shared";

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

export function addReadTools(server: McpServer, ctx: ToolContext): void {
  const { session } = ctx;

  addTool(
    server,
    ctx,
    {
      name: "list_assignments",
      title: "List assignments and tasks",
      description:
        "The student's assignments and personal tasks this semester, by due date, with status and progress. Submitted ones are left out unless asked for. suggestedToday lists the ids worth working on today, most important first.",
      write: false,
      input: z.strictObject({
        course: z.string().trim().min(1).max(80).optional().describe("Course number or part of its name"),
        status: z.enum(WORK_STATUSES).optional(),
        dueFrom: DateOrTimeInput.optional(),
        dueTo: DateOrTimeInput.optional().describe("A date alone includes that whole day"),
        includeSubmitted: z.boolean().default(false),
        offset: Offset,
      }),
    },
    async (q) => {
      const { items, focus } = await listItems(session);
      const from = q.dueFrom ? toInstant(q.dueFrom).getTime() : null;
      const to = q.dueTo ? toInstant(q.dueTo, "end").getTime() + 59_999 : null;
      const course = q.course?.toLowerCase();
      const found = items.filter((i) => {
        if (i.status === "ignored" || i.removed) return false;
        if (q.status ? i.status !== q.status : i.status === "submitted" && !q.includeSubmitted) return false;
        if (course && ![i.course?.number, i.course?.nameHe, i.course?.nameEn].some((n) => n?.toLowerCase().includes(course))) return false;
        if (from === null && to === null) return true;
        if (!i.dueAt) return false;
        const due = Date.parse(i.dueAt);
        return (from === null || due >= from) && (to === null || due <= to);
      });
      return { now: now(), ...page(found.map(itemView), q.offset), suggestedToday: focus };
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "get_assignment",
      title: "Read one assignment or task",
      description: "Everything about one item: its description, the student's own notes, planned work blocks and recent changes.",
      write: false,
      input: z.strictObject(Ref),
    },
    async (ref) => {
      const [item, notes] = await Promise.all([getItem(session, ref), getNotes(session, ref)]);
      return {
        now: now(),
        ...itemView(item),
        url: item.url ?? undefined,
        description: item.descriptionHtml ? truncate(htmlToText(item.descriptionHtml), MAX_DESCRIPTION_CHARS) : undefined,
        notes: truncate(notesToText(notes.doc), MAX_NOTES_READ_CHARS) || undefined,
        parts: item.parts.length ? item.parts.slice(0, 30).map((p) => ({ title: p.title, submitted: p.submitted })) : undefined,
        workBlocks: item.blocks.slice(-20).map(blockView),
        dueDateChanges: item.versions
          .filter((v) => v.field === "due_at")
          .slice(0, 5)
          .map((v) => ({ from: v.oldValue, to: v.newValue, noticed: israelTime(v.detectedAt) })),
      };
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "get_schedule",
      title: "Read the calendar",
      description: `The student's calendar in a range of at most ${MAX_SCHEDULE_DAYS} days: lessons, exams, course events, other calendars, deadlines and planned work blocks. A block's blockId works in update_work_block.`,
      write: false,
      input: z.strictObject({
        from: DateOrTimeInput,
        to: DateOrTimeInput.describe("A date alone includes that whole day"),
        layers: z.array(z.enum(CALENDAR_LAYERS)).min(1).max(CALENDAR_LAYERS.length).optional().describe("Leave out for everything"),
        offset: Offset,
      }),
    },
    async (q) => {
      const from = toInstant(q.from);
      const to = toInstant(q.to, "end");
      if (to <= from) throw new AppError("validation_failed", "The end must be after the start");
      // One spare hour: a range across the autumn clock change is longer than its days.
      if (to.getTime() - from.getTime() > MAX_SCHEDULE_DAYS * DAY_MS + HOUR_MS) throw new AppError("validation_failed", `A range is at most ${MAX_SCHEDULE_DAYS} days`);
      const { items, partial } = await getCalendar(session, { from: from.toISOString(), to: to.toISOString(), layers: q.layers ?? [...CALENDAR_LAYERS] });
      const events = [...items]
        .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))
        .map((i) => ({
          type: i.layer,
          title: i.title,
          start: i.allDay ? i.start : israelTime(i.start),
          end: i.layer === "deadline" ? undefined : i.allDay ? i.end : israelTime(i.end),
          location: i.location ?? undefined,
          status: i.status ?? undefined,
          ...(i.refKind && i.refId ? { item: { kind: i.refKind, id: i.refId } } : {}),
          ...(i.layer === "block" ? { blockId: i.id.replace(/^blk:/, ""), done: i.done, note: i.label ?? undefined } : {}),
          ...(i.afterDeadline ? { afterDeadline: true } : {}),
        }));
      return { now: now(), ...page(events, q.offset), ...(partial.length ? { couldNotLoad: partial } : {}) };
    },
  );

  addTool(
    server,
    ctx,
    { name: "list_courses", title: "List courses", description: "The student's courses this semester. A course's id works as courseId in create_task.", write: false, input: z.strictObject({}) },
    async () => {
      const semester = await resolveSemester(session);
      const courses = semester ? await listEnrollments(session, semester) : [];
      return {
        semester,
        courses: courses.filter((c) => !c.hidden).map((c) => ({ id: c.course.id, number: c.course.number, nameHe: c.course.nameHe, nameEn: c.course.nameEn ?? undefined })),
      };
    },
  );

  addTool(
    server,
    ctx,
    {
      name: "find_free_time",
      title: "Find free time",
      description: "The nearest free slots in the student's calendar to work on one item before it is due. Plans nothing: use plan_work to book one.",
      write: false,
      input: z.strictObject(Ref),
    },
    async (ref) => {
      const { minutes, slots } = await suggestSlots(session, ref);
      return { now: now(), minutes, slots: slots.map((s) => ({ startsAt: israelTime(s.startsAt), endsAt: israelTime(s.endsAt) })) };
    },
  );
}
