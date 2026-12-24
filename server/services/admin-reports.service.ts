import "server-only";
import { z } from "zod";
import {
  BUGS_PAGE,
  type AdminBugsData,
  type AdminBugsQuery,
  type Bug,
  type BugStatus,
  type CreateBugBody,
  type CreateRequestBody,
} from "@/shared/contracts/feedback";
import type { Session } from "../auth/session";
import { adminDb } from "../db/admin";
import { fromDbError, notFound } from "../http/errors";
import { track } from "../observability/analytics";
import { imagesOf, purgeImages } from "./admin-images.service";
import { inOrder } from "./feedback.service";

/**
 * Sending feature requests and bug reports with their pictures, and deleting them. Saving goes
 * through service-only functions, which attach only the student's own pictures in one transaction.
 * The second half is for admins: every caller is a route with `role: "admin"`.
 */

export async function createRequest(session: Session, body: z.output<typeof CreateRequestBody>): Promise<{ id: string }> {
  const { data, error } = await adminDb().rpc("create_feature_request", { p_author: session.userId, p_title: body.title, p_body: body.body, p_images: body.images });
  if (error) throw fromDbError(error, "Request");
  track(session, "feature_requested", {});
  return { id: data };
}

/** My own request, with its votes, comments and pictures. */
export async function deleteRequest(session: Session, id: string): Promise<void> {
  // Before the delete: afterwards nothing says which pictures were its own.
  const images = await imagesOf(session.userId, { requestId: id });
  const { data, error } = await session.db.from("feature_requests").delete().eq("id", id).eq("author_id", session.userId).select("id");
  if (error) throw fromDbError(error, "Request");
  if (!data.length) throw notFound("Request");
  await purgeImages(images);
}

export async function createBug(session: Session, body: z.output<typeof CreateBugBody>, browser: string | null): Promise<{ id: string }> {
  const { data, error } = await adminDb().rpc("create_bug_report", {
    p_reporter: session.userId,
    p_body: body.body,
    p_page: body.page,
    p_browser: browser?.replace(/\p{Cc}/gu, " ").slice(0, 300) || undefined,
    p_images: body.images,
  });
  if (error) throw fromDbError(error, "Report");
  track(session, "bug_reported", {});
  return { id: data };
}

type Picture = { id: string; position: number };

const BUG_COLUMNS = "id, body, page, status, created_at, feedback_images(id, position)" as const;
const toBug = (r: { id: string; body: string; page: string | null; status: string; created_at: string; feedback_images: Picture[] }): Bug => ({
  id: r.id,
  body: r.body,
  page: r.page,
  status: r.status as BugStatus,
  createdAt: r.created_at,
  images: inOrder(r.feedback_images),
});

export async function listMyBugs(session: Session): Promise<Bug[]> {
  const { data, error } = await session.db.from("bug_reports").select(BUG_COLUMNS).eq("reporter_id", session.userId).order("created_at", { ascending: false }).limit(50);
  if (error) throw fromDbError(error, "Report");
  return data.map(toBug);
}

export async function deleteBug(session: Session, id: string): Promise<void> {
  const images = await imagesOf(session.userId, { bugId: id });
  const { data, error } = await session.db.from("bug_reports").delete().eq("id", id).eq("reporter_id", session.userId).select("id");
  if (error) throw fromDbError(error, "Report");
  if (!data.length) throw notFound("Report");
  await purgeImages(images);
}

// --- admins -----------------------------------------------------------------------

export async function listAdminBugs(q: z.output<typeof AdminBugsQuery>): Promise<AdminBugsData> {
  const { data, error } = await adminDb()
    .from("bug_reports")
    .select(`${BUG_COLUMNS}, browser, profiles!bug_reports_reporter_id_fkey(display_name)`)
    .eq("status", q.status)
    .order("created_at", { ascending: false })
    .order("id")
    // One more than a page, to know whether there is a next one.
    .range(q.offset, q.offset + BUGS_PAGE);
  if (error) throw fromDbError(error, "Report");
  return {
    items: data.slice(0, BUGS_PAGE).map((r) => ({ ...toBug(r), browser: r.browser, reporterName: r.profiles.display_name })),
    nextOffset: data.length > BUGS_PAGE ? q.offset + BUGS_PAGE : null,
  };
}

/** Tells the student. The same status again tells nobody. */
export async function setBugStatus(id: string, status: BugStatus): Promise<void> {
  const { data, error } = await adminDb().rpc("set_bug_status", { p_id: id, p_status: status });
  if (error) throw fromDbError(error, "Report");
  if (!data) throw notFound("Report");
}
