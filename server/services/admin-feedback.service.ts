import "server-only";
import {
  QuestionResultsSchema,
  type AdminQuestion,
  type AdminRequest,
  type AdminSummary,
  type FeatureStatus,
  type QuestionOption,
  type QuestionResults,
  type QuestionValues,
  type SettableStatus,
} from "@/shared/contracts/feedback";
import { adminDb } from "../db/admin";
import { AppError, fromDbError, notFound } from "../http/errors";
import { QUESTION_COLUMNS, inOrder, toQuestion } from "./feedback.service";

/** Approving requests, removing comments and asking questions. Service role: every caller is a route with `role: "admin"`. */

export async function pendingSummary(): Promise<AdminSummary> {
  const db = adminDb();
  const [requests, bugs] = await Promise.all([
    db.from("feature_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    db.from("bug_reports").select("id", { count: "exact", head: true }).eq("status", "new"),
  ]);
  if (requests.error) throw fromDbError(requests.error, "Request");
  if (bugs.error) throw fromDbError(bugs.error, "Report");
  return { pending: requests.count ?? 0, newBugs: bugs.count ?? 0 };
}

export async function listAdminRequests(status: FeatureStatus): Promise<AdminRequest[]> {
  const { data, error } = await adminDb()
    .from("feature_requests")
    .select("id, title, body, status, votes, created_at, profiles!feature_requests_author_id_fkey(display_name), feedback_images(id, position)")
    .eq("status", status)
    .order("created_at", { ascending: status === "pending" })
    .limit(200);
  if (error) throw fromDbError(error, "Request");
  return data.map((r) => ({
    id: r.id,
    title: r.title,
    body: r.body,
    status: r.status as FeatureStatus,
    votes: r.votes,
    authorName: r.profiles.display_name,
    createdAt: r.created_at,
    images: inOrder(r.feedback_images),
  }));
}

export async function setRequestStatus(id: string, status: SettableStatus): Promise<void> {
  const { data, error } = await adminDb().rpc("set_feature_request_status", { p_id: id, p_status: status });
  if (error) throw fromDbError(error, "Request");
  if (!data) throw notFound("Request");
}

export async function deleteAnyComment(id: number): Promise<void> {
  const { data, error } = await adminDb().from("feature_comments").delete().eq("id", id).select("id");
  if (error) throw fromDbError(error, "Comment");
  if (!data.length) throw notFound("Comment");
}

const ADMIN_COLUMNS = `${QUESTION_COLUMNS}, status, created_at, opened_at, closed_at` as const;
type AdminRow = Parameters<typeof toQuestion>[0] & { status: string; created_at: string; opened_at: string | null; closed_at: string | null };
const toAdmin = (r: AdminRow): AdminQuestion => ({
  ...toQuestion(r),
  status: r.status as AdminQuestion["status"],
  createdAt: r.created_at,
  openedAt: r.opened_at,
  closedAt: r.closed_at,
});
const toRow = (q: QuestionValues) => ({
  kind: q.kind,
  prompt_he: q.promptHe,
  prompt_en: q.promptEn,
  options: q.options.map((o, i): QuestionOption => ({ id: `o${i + 1}`, he: o.he, en: o.en })),
});

export async function listAdminQuestions(): Promise<AdminQuestion[]> {
  const { data, error } = await adminDb().from("feedback_questions").select(ADMIN_COLUMNS).order("created_at", { ascending: false }).limit(200);
  if (error) throw fromDbError(error, "Question");
  return data.map(toAdmin);
}

export async function createQuestion(adminId: string, q: QuestionValues): Promise<AdminQuestion> {
  const { data, error } = await adminDb().from("feedback_questions").insert({ ...toRow(q), created_by: adminId }).select(ADMIN_COLUMNS).single();
  if (error) throw fromDbError(error, "Question");
  return toAdmin(data);
}

const wrongState = () => new AppError("conflict", "The question is no longer in that state");

/** Drafts only: once students see a question it stays as asked. */
export async function updateQuestion(id: string, q: QuestionValues): Promise<AdminQuestion> {
  const { data, error } = await adminDb().from("feedback_questions").update(toRow(q)).eq("id", id).eq("status", "draft").select(ADMIN_COLUMNS).maybeSingle();
  if (error) throw fromDbError(error, "Question");
  if (!data) throw wrongState();
  return toAdmin(data);
}

export async function deleteQuestion(id: string): Promise<void> {
  const { data, error } = await adminDb().from("feedback_questions").delete().eq("id", id).eq("status", "draft").select("id");
  if (error) throw fromDbError(error, "Question");
  if (!data.length) throw wrongState();
}

/** Shows the question to everyone and notifies every student, once. */
export async function openQuestion(id: string): Promise<void> {
  const { data, error } = await adminDb().rpc("open_feedback_question", { p_id: id });
  if (error) throw fromDbError(error, "Question");
  if (!data) throw wrongState();
}

export async function closeQuestion(id: string): Promise<void> {
  const { data, error } = await adminDb()
    .from("feedback_questions")
    .update({ status: "closed", closed_at: new Date().toISOString() })
    .eq("id", id)
    .eq("status", "open")
    .select("id");
  if (error) throw fromDbError(error, "Question");
  if (!data.length) throw wrongState();
}

export async function questionResults(id: string): Promise<QuestionResults> {
  const q = await adminDb().from("feedback_questions").select("id").eq("id", id).neq("status", "draft").maybeSingle();
  if (q.error) throw fromDbError(q.error, "Question");
  if (!q.data) throw notFound("Question");
  const { data, error } = await adminDb().rpc("feedback_question_results", { p_id: id });
  if (error) throw fromDbError(error, "Question");
  return QuestionResultsSchema.parse(data);
}
