"use client";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  AdminQuestionSchema,
  AdminRequestSchema,
  AdminSummarySchema,
  CreatedRequestSchema,
  FeedResponse,
  QuestionResultsSchema,
  QuestionSchema,
  type AdminQuestion,
  type AdminRequest,
  type AdminSummary,
  type Answer,
  type CreateRequest,
  type FeatureStatus,
  type FeedData,
  type FeedSort,
  type FeedView,
  type Question,
  type QuestionInput,
  type QuestionResults,
  type SettableStatus,
} from "@/shared/contracts/feedback";
import { NotificationsResponse, type MarkRead, type NotificationsData } from "@/shared/contracts/notifications";
import { useGuest } from "@/lib/guest";
import { api } from "./fetcher";
import { useMe } from "./queries";

const FEEDBACK = "/api/v1/feedback";
const ADMIN = "/api/v1/admin/feedback";

const fk = {
  notifications: ["notifications"] as const,
  requests: ["feedback", "requests"] as const,
  questions: ["feedback", "questions"] as const,
  admin: ["feedback-admin"] as const,
  adminSummary: ["feedback-admin", "summary"] as const,
  adminRequests: ["feedback-admin", "requests"] as const,
  adminQuestions: ["feedback-admin", "questions"] as const,
};

// --- notifications ------------------------------------------------------------

/** The bell and the feedback link's dot. Refreshed on focus and every 5 minutes while the tab is visible. */
export function useNotifications() {
  const guest = useGuest();
  return useQuery({
    queryKey: fk.notifications,
    queryFn: ({ signal }) => api<NotificationsData>("/api/v1/notifications", NotificationsResponse, { signal }),
    enabled: !guest,
    refetchInterval: 5 * 60_000,
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: MarkRead) => api<void>("/api/v1/notifications/read", null, { method: "POST", body }),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: fk.notifications });
      qc.setQueryData<NotificationsData>(fk.notifications, (d) => {
        if (!d) return d;
        const items = d.items.map((n) => (("ids" in body ? body.ids.includes(n.id) : n.id <= body.upToId) ? { ...n, read: true } : n));
        return { ...d, items, unread: items.filter((n) => !n.read).length };
      });
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: fk.notifications }),
  });
}

// --- the feed ---------------------------------------------------------------------

type Feed = InfiniteData<FeedData, number>;

export function useFeatureRequests(view: FeedView, sort: FeedSort) {
  return useInfiniteQuery({
    queryKey: [...fk.requests, view, sort],
    queryFn: ({ pageParam, signal }) => api<FeedData>(`${FEEDBACK}/requests?view=${view}&sort=${sort}&offset=${pageParam}`, FeedResponse, { signal }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset,
  });
}

const patchVote = (qc: QueryClient, id: string, voted: boolean) =>
  qc.setQueriesData<Feed>({ queryKey: fk.requests }, (d) =>
    d && {
      ...d,
      pages: d.pages.map((p) => ({ ...p, items: p.items.map((r) => (r.id === id && r.voted !== voted ? { ...r, voted, votes: r.votes + (voted ? 1 : -1) } : r)) })),
    },
  );

/** Shown at once and taken back on failure. No refetch: cards would jump under the pointer. */
export function useVote() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, voted }: { id: string; voted: boolean }) => api<void>(`${FEEDBACK}/requests/${id}/vote`, null, { method: voted ? "PUT" : "DELETE" }),
    onMutate: async ({ id, voted }) => {
      await qc.cancelQueries({ queryKey: fk.requests });
      patchVote(qc, id, voted);
    },
    onError: (_e, { id, voted }) => patchVote(qc, id, !voted),
  });
}

export function useCreateRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ body, key }: { body: CreateRequest; key: string }) =>
      api<{ id: string }>(`${FEEDBACK}/requests`, CreatedRequestSchema, { method: "POST", body, idempotencyKey: key }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: fk.requests });
      void qc.invalidateQueries({ queryKey: fk.admin });
    },
  });
}

export function useDeleteRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`${FEEDBACK}/requests/${id}`, null, { method: "DELETE" }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: fk.requests });
      void qc.invalidateQueries({ queryKey: fk.notifications });
      void qc.invalidateQueries({ queryKey: fk.admin });
    },
  });
}

// --- our questions --------------------------------------------------------------------

export function useOpenQuestions() {
  return useQuery({ queryKey: fk.questions, queryFn: ({ signal }) => api<Question[]>(`${FEEDBACK}/questions`, z.array(QuestionSchema), { signal }) });
}

export function useAnswer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: Answer }) => api<void>(`${FEEDBACK}/questions/${id}/answer`, null, { method: "POST", body: answer }),
    onSuccess: async (_d, { id }) => {
      // A refetch that started before the answer would bring the question back.
      await qc.cancelQueries({ queryKey: fk.questions });
      qc.setQueryData<Question[]>(fk.questions, (d) => d?.filter((q) => q.id !== id));
      void qc.invalidateQueries({ queryKey: fk.notifications });
    },
    onError: () => void qc.invalidateQueries({ queryKey: fk.questions }),
  });
}

// --- admins ------------------------------------------------------------------------------

export function useIsAdmin() {
  return useMe().data?.role === "admin";
}

export function useAdminSummary() {
  const admin = useIsAdmin();
  return useQuery({ queryKey: fk.adminSummary, queryFn: ({ signal }) => api<AdminSummary>(`${ADMIN}/summary`, AdminSummarySchema, { signal }), enabled: admin, refetchInterval: 5 * 60_000 });
}

export function useAdminRequests(status: FeatureStatus) {
  return useQuery({ queryKey: [...fk.adminRequests, status], queryFn: ({ signal }) => api<AdminRequest[]>(`${ADMIN}/requests?status=${status}`, z.array(AdminRequestSchema), { signal }) });
}

export function useAdminQuestions() {
  return useQuery({ queryKey: fk.adminQuestions, queryFn: ({ signal }) => api<AdminQuestion[]>(`${ADMIN}/questions`, z.array(AdminQuestionSchema), { signal }) });
}

export function useQuestionResults(id: string) {
  return useQuery({ queryKey: [...fk.admin, "results", id], queryFn: ({ signal }) => api<QuestionResults>(`${ADMIN}/questions/${id}/results`, QuestionResultsSchema, { signal }) });
}

/** An admin action can change what everyone sees, this admin included. */
function useAdminMutation<V>(run: (v: V) => Promise<unknown>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: run,
    onSettled: () => Promise.all([fk.admin, ["feedback"], fk.notifications].map((queryKey) => qc.invalidateQueries({ queryKey }))),
  });
}

export const useSetRequestStatus = () =>
  useAdminMutation(({ id, status }: { id: string; status: SettableStatus }) => api<void>(`${ADMIN}/requests/${id}`, null, { method: "PATCH", body: { status } }));

export const useSaveQuestion = () =>
  useAdminMutation(({ id, body }: { id: string | null; body: QuestionInput }) =>
    api<AdminQuestion>(id ? `${ADMIN}/questions/${id}` : `${ADMIN}/questions`, AdminQuestionSchema, { method: id ? "PATCH" : "POST", body }),
  );

export const useQuestionAction = () =>
  useAdminMutation(({ id, action }: { id: string; action: "open" | "close" | "delete" }) =>
    action === "delete" ? api<void>(`${ADMIN}/questions/${id}`, null, { method: "DELETE" }) : api<void>(`${ADMIN}/questions/${id}/${action}`, null, { method: "POST" }),
  );
