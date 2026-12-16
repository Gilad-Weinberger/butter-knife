/**
 * Assignment status and progress: the enum, its groups, and the coupling rules
 * of PRD §5.3 Flow C / FR-STATUS. Pure, shared by the server (which applies the
 * rules authoritatively) and the client (optimistic updates).
 */

export const STATUSES = [
  "not_started",
  "stuck",
  "in_progress",
  "final_touches",
  "submitted",
] as const;

export type Status = (typeof STATUSES)[number];

export const STATUS_GROUPS = [
  { id: "todo", statuses: ["not_started"] },
  { id: "in_progress", statuses: ["stuck", "in_progress"] },
  { id: "complete", statuses: ["final_touches", "submitted"] },
] as const satisfies ReadonlyArray<{ id: string; statuses: readonly Status[] }>;

export type StatusGroupId = (typeof STATUS_GROUPS)[number]["id"];

/** Keyboard shortcut (1–5) for each status, in display order. */
export const STATUS_SHORTCUT: Record<Status, number> = {
  not_started: 1,
  stuck: 2,
  in_progress: 3,
  final_touches: 4,
  submitted: 5,
};

export function isStatus(value: unknown): value is Status {
  return typeof value === "string" && (STATUSES as readonly string[]).includes(value);
}

export function isOpen(status: Status): boolean {
  return status !== "submitted";
}

export interface StateValues {
  status: Status;
  progress: number;
}

export interface StatePatch {
  status?: Status;
  progress?: number;
}

export type Suggestion =
  | { field: "progress"; value: number }
  | { field: "status"; value: Status };

export interface CouplingResult extends StateValues {
  /** Fields the rules changed on their own (the UI offers "Undo"). */
  coupled: Array<"status" | "progress">;
  /** Changes the UI may suggest but must not apply automatically. */
  suggestions: Suggestion[];
}

export function clampProgress(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/**
 * Applies a user's patch to the current state, following the coupling rules:
 * - progress above 0 while Not started → In progress
 * - status Submitted → progress 100
 * - status Final touches with progress below 75 → suggest 90
 * - progress 100 → suggest Final touches (never auto-Submitted)
 */
export function applyCoupling(current: StateValues, patch: StatePatch): CouplingResult {
  let status = patch.status ?? current.status;
  let progress = patch.progress !== undefined ? clampProgress(patch.progress) : current.progress;
  const coupled: CouplingResult["coupled"] = [];
  const suggestions: Suggestion[] = [];

  if (patch.progress !== undefined && patch.status === undefined && progress > 0 && status === "not_started") {
    status = "in_progress";
    coupled.push("status");
  }

  if (patch.status === "submitted" && patch.progress === undefined && progress !== 100) {
    progress = 100;
    coupled.push("progress");
  }

  if (patch.status === "final_touches" && progress < 75) {
    suggestions.push({ field: "progress", value: 90 });
  }

  if (
    patch.progress !== undefined &&
    progress === 100 &&
    patch.status === undefined &&
    status !== "final_touches" &&
    status !== "submitted"
  ) {
    suggestions.push({ field: "status", value: "final_touches" });
  }

  return { status, progress, coupled, suggestions };
}
