import "server-only";
import { z } from "zod";
import {
  FEED_PAGE,
  QuestionOptionSchema,
  type Answer,
  type CreateRequestBody,
  type FeatureRequest,
  type FeatureStatus,
  type FeedData,
  type FeedQuery,
  type Question,
  type QuestionKind,
} from "@/shared/contracts/feedback";
import { checkAnswer } from "@/shared/domain/feedback";
import type { Session } from "../auth/session";
import { AppError, fromDbError, notFound } from "../http/errors";
import { logger } from "../observability/logger";

/** Feature requests, votes and answers, as the student (RLS applies). Admin side: admin-feedback.service.ts. */

export async function listRequests(session: Session, q: z.output<typeof FeedQuery>): Promise<FeedData> {
  const [feed, own] = await Promise.all([
    // One more than a page, to know whether there is a next one.
    session.db.rpc("get_feature_requests", { p_view: q.view, p_sort: q.sort, p_limit: FEED_PAGE + 1, p_offset: q.offset }),
    q.offset === 0
      ? session.db
          .from("feature_requests")
          .select("id, title, body, status, votes, published_at")
          .eq("author_id", session.userId)
          .in("status", ["pending", "hidden"])
          .order("created_at", { ascending: false })
          .limit(50)
      : { data: [], error: null },
  ]);
  if (feed.error) throw fromDbError(feed.error, "Request");
  if (own.error) throw fromDbError(own.error, "Request");
  type Row = { id: string; title: string; body: string | null; status: string; votes: number; published_at: string | null };
  const toRequest = (r: Row, mine: boolean, voted: boolean): FeatureRequest => ({
    id: r.id,
    title: r.title,
    body: r.body,
    status: r.status as FeatureStatus,
    votes: r.votes,
    publishedAt: r.published_at,
    mine,
    voted,
  });
  return {
    items: feed.data.slice(0, FEED_PAGE).map((r) => toRequest(r, r.mine, r.voted)),
    nextOffset: feed.data.length > FEED_PAGE ? q.offset + FEED_PAGE : null,
    unpublished: own.data.map((r) => toRequest(r, true, false)),
  };
}

export async function createRequest(session: Session, body: z.output<typeof CreateRequestBody>): Promise<{ id: string }> {
  const { data, error } = await session.db
    .from("feature_requests")
    .insert({ author_id: session.userId, title: body.title, body: body.body ?? null })
    .select("id")
    .single();
  if (error) throw fromDbError(error, "Request");
  return data;
}

export async function deleteRequest(session: Session, id: string): Promise<void> {
  const { data, error } = await session.db.from("feature_requests").delete().eq("id", id).eq("author_id", session.userId).select("id");
  if (error) throw fromDbError(error, "Request");
  if (!data.length) throw notFound("Request");
}

/** Repeat-safe: a second vote changes nothing. */
export async function vote(session: Session, requestId: string): Promise<void> {
  const { error } = await session.db
    .from("feature_votes")
    .upsert({ request_id: requestId, user_id: session.userId }, { onConflict: "request_id,user_id", ignoreDuplicates: true });
  if (error) throw fromDbError(error, "Request");
}

export async function unvote(session: Session, requestId: string): Promise<void> {
  const { error } = await session.db.from("feature_votes").delete().eq("request_id", requestId).eq("user_id", session.userId);
  if (error) throw fromDbError(error, "Request");
}

const Options = z.array(QuestionOptionSchema);
export const QUESTION_COLUMNS = "id, kind, prompt_he, prompt_en, options";
export function toQuestion(r: { id: string; kind: string; prompt_he: string; prompt_en: string | null; options: unknown }): Question {
  const options = Options.safeParse(r.options);
  return { id: r.id, kind: r.kind as QuestionKind, promptHe: r.prompt_he, promptEn: r.prompt_en, options: options.success ? options.data : [] };
}

/** Open questions this student hasn't answered or skipped, oldest first. */
export async function listOpenQuestions(session: Session): Promise<Question[]> {
  const { data, error } = await session.db.from("feedback_questions").select(QUESTION_COLUMNS).eq("status", "open").order("opened_at").order("id");
  if (error) throw fromDbError(error, "Question");
  if (!data.length) return [];
  const mine = await session.db
    .from("feedback_answers")
    .select("question_id")
    .eq("user_id", session.userId)
    .in("question_id", data.map((q) => q.id));
  if (mine.error) throw fromDbError(mine.error, "Answer");
  const handled = new Set(mine.data.map((a) => a.question_id));
  return data.filter((q) => !handled.has(q.id)).map(toQuestion);
}

/** One answer per student: 409 the second time, 404 once the question is closed. */
export async function answerQuestion(session: Session, id: string, answer: Answer): Promise<void> {
  const { data, error } = await session.db.from("feedback_questions").select(QUESTION_COLUMNS).eq("id", id).eq("status", "open").maybeSingle();
  if (error) throw fromDbError(error, "Question");
  if (!data) throw notFound("Question");
  if (!checkAnswer(toQuestion(data), answer)) throw new AppError("validation_failed", "The answer doesn't fit the question");

  const saved = await session.db.from("feedback_answers").insert({
    question_id: id,
    user_id: session.userId,
    option_ids: "optionIds" in answer ? answer.optionIds : [],
    body: "text" in answer ? answer.text : null,
    skipped: "skip" in answer,
  });
  if (saved.error) throw fromDbError(saved.error, "Answer");

  // The answer is in: a notification that stays unread is not worth failing for.
  const read = await session.db
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", session.userId)
    .eq("kind", "question")
    .eq("payload->>questionId", id)
    .is("read_at", null);
  if (read.error) logger.warn("feedback.mark_read_failed", { code: read.error.code });
}
