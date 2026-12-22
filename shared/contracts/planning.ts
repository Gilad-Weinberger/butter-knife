import { z } from "zod";
import { STATUSES } from "../domain/status";
import { IsoDateTime, Uuid } from "./common";

export const StatusSchema = z.enum(STATUSES);

export const CourseRefSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  nameHe: z.string(),
  nameEn: z.string().nullable(),
  colorIndex: z.number().int(),
});
export type CourseRef = z.infer<typeof CourseRefSchema>;

/** One Gradescope assignment of a card that joins several: often one per question. */
export const ItemPartSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  url: z.string().nullable(),
  submitted: z.boolean(),
  dueAt: z.string(),
  /** The question its title names ("1", "2a"); null when the titles don't tell the parts apart. */
  label: z.string().nullable(),
});
export type ItemPart = z.infer<typeof ItemPartSchema>;

/** A sidebar card: an assignment from a feed, or a custom task. */
export const ItemSchema = z.object({
  kind: z.enum(["assignment", "task"]),
  id: z.uuid(),
  title: z.string(),
  course: CourseRefSchema.nullable(),
  source: z.enum(["moodle", "grpp", "webwork", "gradescope", "manual", "task"]),
  dueAt: z.string().nullable(),
  canonicalDueAt: z.string().nullable(),
  extended: z.boolean(),
  opensAt: z.string().nullable(),
  url: z.string().nullable(),
  status: StatusSchema,
  progress: z.number().int(),
  /** A WebWork set synced by the extension: status and progress come from WebWork, read-only. */
  progressSynced: z.boolean(),
  /** WebWork only: the student's score on the set, 0-100 (null when unknown). */
  successRate: z.number().int().nullable(),
  version: z.number().int(),
  isNew: z.boolean(),
  movedAt: z.string().nullable(),
  removed: z.boolean(),
  plannedMinutes: z.number().int(),
  estimateHours: z.number().nullable(),
  /**
   * Gradescope assignments merged into this Moodle one, or the questions of one homework joined
   * into this card (its id is then one of theirs). dueAt and status follow them.
   */
  parts: z.array(ItemPartSchema),
});
export type Item = z.infer<typeof ItemSchema>;

export const ItemsResponse = z.object({ items: z.array(ItemSchema), focus: z.array(z.uuid()) });
export type ItemsData = z.infer<typeof ItemsResponse>;

export const ItemsQuery = z.object({ semester: z.string().regex(/^\d{4}0[1-3]$/).optional() });

export const WorkBlockSchema = z.object({
  id: z.uuid(),
  assignmentId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  startsAt: z.string(),
  endsAt: z.string(),
  note: z.string().nullable(),
  done: z.boolean(),
});
export type WorkBlock = z.infer<typeof WorkBlockSchema>;

export const VersionEntrySchema = z.object({
  field: z.string(),
  oldValue: z.string().nullable(),
  newValue: z.string().nullable(),
  detectedAt: z.string(),
});

export const ItemDetailSchema = ItemSchema.extend({
  descriptionHtml: z.string().nullable(),
  versions: z.array(VersionEntrySchema),
  blocks: z.array(WorkBlockSchema),
  notesVersion: z.number().int(),
  suggestedSessionMinutes: z.number().int(),
  pulse: z.record(z.string(), z.unknown()).nullable(),
  /** The card this Gradescope assignment is shown in: a Moodle one, or its homework's joined card. */
  partOf: z.object({ id: z.uuid(), title: z.string() }).nullable(),
  /** A Gradescope assignment the student separated by hand: never joined automatically. */
  separated: z.boolean(),
});
export type ItemDetail = z.infer<typeof ItemDetailSchema>;

export const PatchStateBody = z
  .object({
    status: StatusSchema.optional(),
    progress: z.number().int().min(0).max(100).optional(),
    estimateHours: z.number().min(0.5).max(100).nullable().optional(),
  })
  .strict()
  .refine((b) => Object.keys(b).length > 0, "empty patch");
export type PatchState = z.infer<typeof PatchStateBody>;

export const StateResultSchema = z.object({
  status: StatusSchema,
  progress: z.number().int(),
  version: z.number().int(),
  coupled: z.array(z.enum(["status", "progress"])),
  suggestions: z.array(z.object({ field: z.enum(["status", "progress"]), value: z.union([z.string(), z.number()]) })),
  estimateHours: z.number().nullable(),
});
export type StateResult = z.infer<typeof StateResultSchema>;

/** Notes are Tiptap JSON. The server checks node and mark types against an allow-list. */
export const NotesSchema = z.object({ doc: z.unknown().nullable(), version: z.number().int() });
export type Notes = z.infer<typeof NotesSchema>;
export const PutNotesBody = z.object({ doc: z.unknown(), version: z.number().int().min(0) }).strict();

export const CreateTaskBody = z
  .object({
    title: z.string().trim().min(1).max(200),
    courseId: Uuid.nullable().optional(),
    dueAt: IsoDateTime.nullable().optional(),
    estimateHours: z.number().min(0.5).max(100).nullable().optional(),
  })
  .strict();
export const PatchTaskBody = CreateTaskBody.partial().strict();

export const CreateBlockBody = z
  .object({
    assignmentId: Uuid.optional(),
    taskId: Uuid.optional(),
    startsAt: IsoDateTime,
    endsAt: IsoDateTime,
    note: z.string().max(500).nullable().optional(),
  })
  .strict()
  .refine((b) => Boolean(b.assignmentId) !== Boolean(b.taskId), "exactly one of assignmentId or taskId");
export const PatchBlockBody = z
  .object({
    startsAt: IsoDateTime.optional(),
    endsAt: IsoDateTime.optional(),
    note: z.string().max(500).nullable().optional(),
    done: z.boolean().optional(),
  })
  .strict();

export const SuggestedSlotsSchema = z.object({
  minutes: z.number().int(),
  slots: z.array(z.object({ startsAt: z.string(), endsAt: z.string() })),
});
export type SuggestedSlots = z.infer<typeof SuggestedSlotsSchema>;

export const CALENDAR_LAYERS = ["lesson", "exam", "course_event", "external", "deadline", "block"] as const;
export const CalendarQuery = z.object({
  from: IsoDateTime,
  to: IsoDateTime,
  layers: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(",").filter((l): l is (typeof CALENDAR_LAYERS)[number] => (CALENDAR_LAYERS as readonly string[]).includes(l)) : [...CALENDAR_LAYERS])),
});

export const CalendarItemSchema = z.object({
  id: z.string(),
  layer: z.enum(CALENDAR_LAYERS),
  title: z.string(),
  start: z.string(),
  end: z.string(),
  allDay: z.boolean(),
  colorIndex: z.number().int().nullable(),
  courseId: z.string().nullable(),
  refKind: z.enum(["assignment", "task"]).nullable(),
  refId: z.string().nullable(),
  location: z.string().nullable(),
  status: StatusSchema.nullable(),
  done: z.boolean().nullable(),
  afterDeadline: z.boolean(),
  label: z.string().nullable(),
  /** Lessons: who teaches this one (lecturer or TA), from the catalog. */
  staff: z.string().nullable(),
  /** Deadlines of several Gradescope assignments: submitted or not, in order. Empty otherwise. */
  parts: z.array(z.boolean()),
});
export type CalendarItem = z.infer<typeof CalendarItemSchema>;
export const CalendarResponse = z.object({ items: z.array(CalendarItemSchema) });
