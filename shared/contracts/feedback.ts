import { z } from "zod";

/** The feedback page: feature requests with votes, and our questions to students. */
export const FEATURE_STATUSES = ["pending", "open", "planned", "in_progress", "done", "declined", "hidden"] as const;
export type FeatureStatus = (typeof FEATURE_STATUSES)[number];
/** What an admin can set. Nothing goes back to pending. */
export const SETTABLE_STATUSES = ["open", "planned", "in_progress", "done", "declined", "hidden"] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

export const FEED_VIEWS = ["all", "planned", "done", "declined"] as const;
export type FeedView = (typeof FEED_VIEWS)[number];
export const FEED_SORTS = ["top", "new"] as const;
export type FeedSort = (typeof FEED_SORTS)[number];
export const FEED_PAGE = 30;

export const TITLE_MIN = 3;
export const TITLE_MAX = 120;
export const BODY_MAX = 2000;
export const COMMENT_MAX = 1000;
export const COMMENTS_PAGE = 50;
export const PROMPT_MIN = 3;
export const PROMPT_MAX = 300;
export const OPTION_MAX = 120;
export const OPTIONS_MIN = 2;
export const OPTIONS_MAX = 8;

// Pictures: the browser makes them smaller, the server refuses anything over these.
export const IMAGES_MAX = 3;
export const IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const IMAGE_MAX_SIDE = 4096;
export const UploadedImageSchema = z.object({ id: z.uuid(), width: z.number().int(), height: z.number().int() });
export type UploadedImage = z.infer<typeof UploadedImageSchema>;
/** Uploaded before, by the same student. In the order to show them. */
const Images = z.array(z.uuid()).max(IMAGES_MAX).refine((a) => new Set(a).size === a.length, "duplicate").default([]);
/** /api/v1/feedback/images/:id for each. */
const ImageIds = z.array(z.uuid());

const oneLine = (min: number, max: number) => z.string().trim().min(min).max(max).regex(/^\P{Cc}*$/u);
/** Free text: line breaks and tabs are fine, other control characters are not. */
const longText = (max: number) => z.string().trim().max(max).regex(/^(?:[\n\r\t]|\P{Cc})*$/u);

export const FeedQuery = z.object({
  view: z.enum(FEED_VIEWS).default("all"),
  sort: z.enum(FEED_SORTS).default("top"),
  offset: z.coerce.number().int().min(0).max(10_000).default(0),
});

export const FeatureRequestSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string().nullable(),
  status: z.enum(FEATURE_STATUSES),
  votes: z.number().int(),
  comments: z.number().int(),
  publishedAt: z.string().nullable(),
  mine: z.boolean(),
  voted: z.boolean(),
  images: ImageIds,
});
export type FeatureRequest = z.infer<typeof FeatureRequestSchema>;

export const FeedResponse = z.object({
  items: z.array(FeatureRequestSchema),
  nextOffset: z.number().int().nullable(),
  /** My requests that others can't see: waiting for approval, or not published. First page only. */
  unpublished: z.array(FeatureRequestSchema),
});
export type FeedData = z.infer<typeof FeedResponse>;

export const CreateRequestBody = z
  .object({ title: oneLine(TITLE_MIN, TITLE_MAX), body: longText(BODY_MAX).transform((s) => s || undefined).optional(), images: Images })
  .strict();
export type CreateRequest = z.input<typeof CreateRequestBody>;
export const CreatedRequestSchema = z.object({ id: z.uuid() });

// --- comments ---------------------------------------------------------------------

export const CommentSchema = z.object({
  /** Also the reading order. */
  id: z.number().int(),
  authorName: z.string(),
  body: z.string(),
  createdAt: z.string(),
  mine: z.boolean(),
});
export type Comment = z.infer<typeof CommentSchema>;

/** `after`: the last comment already shown. */
export const CommentsQuery = z.object({ after: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).default(0) });
export const CommentsResponse = z.object({ items: z.array(CommentSchema), nextAfter: z.number().int().nullable() });
export type CommentsData = z.infer<typeof CommentsResponse>;

export const CreateCommentBody = z.object({ body: longText(COMMENT_MAX).min(1) }).strict();
export const CreatedCommentSchema = z.object({ id: z.number().int(), createdAt: z.string() });
export type CreatedComment = z.infer<typeof CreatedCommentSchema>;

// --- bug reports: seen by their writer and by admins ------------------------------------

export const BUG_STATUSES = ["new", "in_progress", "fixed", "closed"] as const;
export type BugStatus = (typeof BUG_STATUSES)[number];
export const BUG_MIN = 3;
export const BUGS_PAGE = 30;

export const BugSchema = z.object({
  id: z.uuid(),
  body: z.string(),
  page: z.string().nullable(),
  status: z.enum(BUG_STATUSES),
  createdAt: z.string(),
  images: ImageIds,
});
export type Bug = z.infer<typeof BugSchema>;

export const CreateBugBody = z
  .object({
    body: longText(BODY_MAX).min(BUG_MIN),
    /** The page it happened on: its path, with ids left out. */
    page: z.string().max(200).regex(/^\/[\w/:.-]*$/).optional(),
    images: Images,
  })
  .strict();
export type CreateBug = z.input<typeof CreateBugBody>;

// --- our questions ------------------------------------------------------------------

export const QUESTION_KINDS = ["single", "multiple", "text"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

export const QuestionOptionSchema = z.object({ id: z.string(), he: z.string(), en: z.string().nullable() });
export type QuestionOption = z.infer<typeof QuestionOptionSchema>;

export const QuestionSchema = z.object({
  id: z.uuid(),
  kind: z.enum(QUESTION_KINDS),
  promptHe: z.string(),
  promptEn: z.string().nullable(),
  options: z.array(QuestionOptionSchema),
});
export type Question = z.infer<typeof QuestionSchema>;

export const AnswerBody = z.union([
  z
    .object({ optionIds: z.array(z.string().min(1).max(8)).min(1).max(OPTIONS_MAX).refine((a) => new Set(a).size === a.length, "duplicate") })
    .strict(),
  z.object({ text: longText(BODY_MAX).min(1) }).strict(),
  z.object({ skip: z.literal(true) }).strict(),
]);
export type Answer = z.infer<typeof AnswerBody>;

// --- admins ---------------------------------------------------------------------

export const AdminSummarySchema = z.object({ pending: z.number().int(), newBugs: z.number().int() });
export type AdminSummary = z.infer<typeof AdminSummarySchema>;

export const AdminRequestsQuery = z.object({ status: z.enum(FEATURE_STATUSES).default("pending") });
export const AdminRequestSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  body: z.string().nullable(),
  status: z.enum(FEATURE_STATUSES),
  votes: z.number().int(),
  authorName: z.string(),
  createdAt: z.string(),
  images: ImageIds,
});
export type AdminRequest = z.infer<typeof AdminRequestSchema>;

export const AdminBugsQuery = z.object({ status: z.enum(BUG_STATUSES).default("new"), offset: z.coerce.number().int().min(0).max(10_000).default(0) });
export const AdminBugSchema = BugSchema.extend({ browser: z.string().nullable(), reporterName: z.string() });
export type AdminBug = z.infer<typeof AdminBugSchema>;
export const AdminBugsResponse = z.object({ items: z.array(AdminBugSchema), nextOffset: z.number().int().nullable() });
export type AdminBugsData = z.infer<typeof AdminBugsResponse>;
export const SetBugStatusBody = z.object({ status: z.enum(BUG_STATUSES) }).strict();

export const SetStatusBody = z.object({ status: z.enum(SETTABLE_STATUSES) }).strict();

const english = (min: number, max: number) => oneLine(min, max).nullable().default(null);
export const QuestionBody = z
  .object({
    kind: z.enum(QUESTION_KINDS),
    promptHe: oneLine(PROMPT_MIN, PROMPT_MAX),
    promptEn: english(PROMPT_MIN, PROMPT_MAX),
    options: z
      .array(z.object({ he: oneLine(1, OPTION_MAX), en: english(1, OPTION_MAX) }).strict())
      .max(OPTIONS_MAX)
      .default([]),
  })
  .strict()
  .superRefine((q, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (q.kind === "text" ? q.options.length > 0 : q.options.length < OPTIONS_MIN) issue("options", "wrong number of options");
    // Half-translated questions would mix languages for English readers.
    if (q.options.some((o) => (o.en === null) !== (q.promptEn === null))) issue("promptEn", "translate everything or nothing");
  });
export type QuestionInput = z.input<typeof QuestionBody>;
export type QuestionValues = z.output<typeof QuestionBody>;

export const AdminQuestionSchema = QuestionSchema.extend({
  status: z.enum(["draft", "open", "closed"]),
  createdAt: z.string(),
  openedAt: z.string().nullable(),
  closedAt: z.string().nullable(),
});
export type AdminQuestion = z.infer<typeof AdminQuestionSchema>;

export const QuestionResultsSchema = z.object({
  answered: z.number().int(),
  skipped: z.number().int(),
  /** People per option id. */
  counts: z.record(z.string(), z.number().int()),
  /** The newest 200 text answers, without who wrote them. */
  texts: z.array(z.object({ text: z.string(), createdAt: z.string() })),
});
export type QuestionResults = z.infer<typeof QuestionResultsSchema>;
