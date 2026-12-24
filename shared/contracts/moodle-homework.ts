import { z } from "zod";

/** Homework on the student's own Moodle: its files, and handing it in (docs/adr/0007). */

/** Our host takes 4.5 MB per request. Larger files are handed in on Moodle itself. */
export const UPLOAD_MAX_BYTES = 4_000_000;
/** The uploaded file's name, URI-encoded, and the receipt of the files sent before it. */
export const FILE_NAME_HEADER = "x-cfpp-file-name";
export const RECEIPT_HEADER = "x-cfpp-receipt";

/** Why it can only be handed in on Moodle itself. */
export const SUBMIT_REASONS = ["off", "not_connected", "not_assignment", "unsupported", "other_type", "not_open", "closed", "locked", "statement_unavailable"] as const;
export type SubmitReason = (typeof SUBMIT_REASONS)[number];

const NamedFile = z.object({ name: z.string(), size: z.number().int() });

export const MoodleHomeworkSchema = z.object({
  reason: z.enum(SUBMIT_REASONS).nullable(),
  /** The assignment's page on Moodle, when known. */
  url: z.string().nullable(),
  maxFiles: z.number().int(),
  /** Per file. Null: Moodle doesn't say. */
  maxBytes: z.number().int().nullable(),
  /** ".pdf", ".zip"… Null: any. */
  extensions: z.array(z.string()).nullable(),
  late: z.boolean(),
  /** One submission for the whole group. */
  team: z.boolean(),
  /** What the student must agree to. */
  statement: z.string().nullable(),
  current: z.object({ status: z.string(), files: z.array(NamedFile), modifiedAt: z.string().nullable() }).nullable(),
});
export type MoodleHomework = z.infer<typeof MoodleHomeworkSchema>;

export const UploadReceiptSchema = z.object({ receipt: z.string(), files: z.array(NamedFile) });
export type UploadReceipt = z.infer<typeof UploadReceiptSchema>;

export const SubmitBody = z.object({ receipt: z.string().min(1).max(8000), acceptStatement: z.boolean().default(false) }).strict();
export type Submit = z.input<typeof SubmitBody>;
/**
 * done: Moodle was asked again and has these files · draft: saved there, not handed in ·
 * unconfirmed: no way to tell, so the student has to look · refused: Moodle said no, nothing changed.
 */
export const SubmitResultSchema = z.object({ state: z.enum(["done", "draft", "unconfirmed", "refused"]), at: z.string().nullable(), url: z.string().nullable() });
export type SubmitResult = z.infer<typeof SubmitResultSchema>;

export const FILE_ORIGINS = ["attached", "found", "chosen"] as const;
export const AssignmentFileSchema = z.object({ key: z.string(), name: z.string(), size: z.number().int(), origin: z.enum(FILE_ORIGINS) });
export type AssignmentFile = z.infer<typeof AssignmentFileSchema>;
export const CHOICES_MAX = 5;
export const AssignmentFilesSchema = z.object({
  /** False: nothing to show here (no Moodle connection, or Moodle no longer has the assignment). */
  available: z.boolean(),
  files: z.array(AssignmentFileSchema),
  courseUrl: z.string().nullable(),
  /** The student's own choice. [] is "none of these", null is no choice. */
  chosen: z.array(z.number().int()).nullable(),
  /** With ?all=1: everything on the course page that can be chosen. */
  items: z.array(z.object({ id: z.number().int(), name: z.string(), section: z.string(), folder: z.boolean() })),
});
export type AssignmentFiles = z.infer<typeof AssignmentFilesSchema>;
/** Everything saved, loaded with the page, so a popup shows its files at once. */
export const SavedFilesSchema = z.object({
  /** By assignment id. */
  files: z.record(z.string(), AssignmentFilesSchema),
  /** Homework not looked up yet. */
  missing: z.array(z.uuid()),
});
export type SavedFiles = z.infer<typeof SavedFilesSchema>;
export const AssignmentFilesQuery = z.object({ all: z.enum(["1"]).optional() });
/** null: forget the choice and look again. */
export const ChooseFilesBody = z
  .object({ moduleIds: z.array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER)).max(CHOICES_MAX).refine((a) => new Set(a).size === a.length, "duplicate").nullable() })
  .strict();
export type ChooseFiles = z.infer<typeof ChooseFilesBody>;
