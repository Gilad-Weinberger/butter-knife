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

/** Progress from which the slider sets Final touches. */
export const FINAL_TOUCHES_FROM = 90;

/**
 * The status a progress value implies on its own: 0 → Not started, 1–89 → In progress,
 * 90–99 → Final touches, 100 → Submitted. Stuck is kept below 90.
 */
function statusForProgress(progress: number, current: Status): Status {
  if (progress === 0) return "not_started";
  if (progress === 100) return "submitted";
  if (progress >= FINAL_TOUCHES_FROM) return "final_touches";
  return current === "stuck" ? "stuck" : "in_progress";
}

/**
 * Applies a user's patch to the current state, following the coupling rules:
 * - progress alone sets the status: 0 → Not started, 1–89 → In progress
 *   (Stuck is kept), 90–99 → Final touches, 100 → Submitted
 * - status Submitted → progress 100; status Not started → progress 0
 * - status Final touches with progress below 90 → suggest 90
 */
export function applyCoupling(current: StateValues, patch: StatePatch): CouplingResult {
  let status = patch.status ?? current.status;
  let progress = patch.progress !== undefined ? clampProgress(patch.progress) : current.progress;
  const coupled: CouplingResult["coupled"] = [];
  const suggestions: Suggestion[] = [];

  if (patch.progress !== undefined && patch.status === undefined) {
    const next = statusForProgress(progress, status);
    if (next !== status) {
      status = next;
      coupled.push("status");
    }
  }

  if (patch.progress === undefined && patch.status !== undefined) {
    const target = patch.status === "submitted" ? 100 : patch.status === "not_started" ? 0 : null;
    if (target !== null && progress !== target) {
      progress = target;
      coupled.push("progress");
    }
  }

  if (patch.status === "final_touches" && progress < FINAL_TOUCHES_FROM) {
    suggestions.push({ field: "progress", value: FINAL_TOUCHES_FROM });
  }

  return { status, progress, coupled, suggestions };
}
