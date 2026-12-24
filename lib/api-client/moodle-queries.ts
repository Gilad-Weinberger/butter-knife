"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Item } from "@/shared/contracts/planning";
import {
  AssignmentFilesSchema,
  FILE_NAME_HEADER,
  MoodleHomeworkSchema,
  RECEIPT_HEADER,
  SubmitResultSchema,
  UploadReceiptSchema,
  type AssignmentFiles,
  type MoodleHomework,
  type Submit,
  type SubmitResult,
  type UploadReceipt,
} from "@/shared/contracts/moodle-homework";
import { primaryLink } from "@/shared/domain/item-link";
import { isOpen } from "@/shared/domain/status";
import { MOODLE_SUBMIT_ENABLED } from "@/shared/moodle-submit-switch";
import { api } from "./fetcher";
import { useActiveSemester, useFeeds } from "./queries";

const base = (id: string) => `/api/v1/assignments/${id}/moodle`;
const filesKey = (id: string) => ["moodle-files", id] as const;

/** Moodle itself is connected this semester, not only its calendar. */
export function useMoodleConnected(): boolean {
  const semester = useActiveSemester();
  return useFeeds().data?.some((f) => f.kind === "moodle_ws" && f.semester === semester && f.status !== "broken" && f.status !== "expired") ?? false;
}

/** Whether to offer it. The real check, with Moodle, comes when the student presses the button. */
export function useCanSubmit(item: Pick<Item, "source" | "status" | "removed" | "url" | "parts"> | null): boolean {
  const connected = useMoodleConnected();
  if (!MOODLE_SUBMIT_ENABLED || !connected || !item || item.source !== "moodle" || item.removed || !isOpen(item.status) || item.parts.length > 0) return false;
  // Moodle's own page address says what it is; a quiz has nothing to send.
  const activity = /\/mod\/([a-z0-9_]+)\//.exec(primaryLink(item)?.url ?? "")?.[1];
  return activity === undefined || activity === "assign";
}

export function useHomework(id: string) {
  return useQuery({
    queryKey: ["moodle-homework", id],
    queryFn: ({ signal }) => api<MoodleHomework>(base(id), MoodleHomeworkSchema, { signal }),
    // Fresh each time it's opened, and never again under the student's hands.
    gcTime: 0,
    staleTime: Infinity,
    retry: false,
  });
}

/** One file at a time: each receipt carries the ones before it. */
export function uploadHomework(id: string, file: File, receipt: string | null) {
  const headers = { [FILE_NAME_HEADER]: encodeURIComponent(file.name), ...(receipt ? { [RECEIPT_HEADER]: receipt } : {}) };
  return api<UploadReceipt>(`${base(id)}/uploads`, UploadReceiptSchema, { method: "POST", raw: new Blob([file], { type: "application/octet-stream" }), headers });
}
export function submitHomework(id: string, body: Submit) {
  return api<SubmitResult>(`${base(id)}/submit`, SubmitResultSchema, { method: "POST", body, idempotencyKey: crypto.randomUUID() });
}

export function useAssignmentFiles(id: string, enabled: boolean) {
  return useQuery({
    queryKey: filesKey(id),
    queryFn: ({ signal }) => api<AssignmentFiles>(`${base(id)}/files`, AssignmentFilesSchema, { signal }),
    enabled,
    staleTime: 10 * 60_000,
    gcTime: 10 * 60_000,
    retry: false,
  });
}
/** Everything on the course page that could be the assignment's file. */
export function useCourseFiles(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...filesKey(id), "all"],
    queryFn: ({ signal }) => api<AssignmentFiles>(`${base(id)}/files?all=1`, AssignmentFilesSchema, { signal }),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
  });
}
export function useChooseFiles(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (moduleIds: number[]) => api<void>(`${base(id)}/files`, null, { method: "PUT", body: { moduleIds } }),
    onSuccess: () => qc.invalidateQueries({ queryKey: filesKey(id) }),
  });
}
export const fileHref = (id: string, key: string) => `${base(id)}/files/${key}`;
