import "server-only";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { Item, WorkBlock } from "@/shared/contracts/planning";
import { israelTime } from "../format";
import { runTool, type ToolContext } from "../run-tool";

/** How an assignment or task is named in every tool. */
export const Ref = {
  kind: z.enum(["assignment", "task"]).describe("From the item's kind"),
  id: z.uuid().describe("From the item's id"),
};

export const Offset = z.number().int().min(0).max(5000).default(0).describe("nextOffset of the previous page");

/** Registers one tool so that it can only run through runTool. */
export function addTool<S extends z.ZodType>(
  server: McpServer,
  ctx: ToolContext,
  tool: { name: string; title: string; description: string; write: boolean; input: S },
  work: (input: z.output<S>) => Promise<unknown>,
): void {
  const schema: z.ZodType<unknown> = tool.input;
  server.registerTool(
    tool.name,
    {
      title: tool.title,
      description: tool.description,
      inputSchema: schema,
      annotations: tool.write
        ? { title: tool.title, readOnlyHint: false, destructiveHint: false, openWorldHint: false }
        : { title: tool.title, readOnlyHint: true, openWorldHint: false },
    },
    async (input) => runTool(ctx, tool, () => work(input as z.output<S>)),
  );
}

export const now = () => israelTime(new Date());

/** One card as Claude sees it. Empty fields are left out. */
export function itemView(i: Item) {
  return {
    kind: i.kind,
    id: i.id,
    title: i.title,
    course: i.course ? `${i.course.number} ${i.course.nameEn ?? i.course.nameHe}` : undefined,
    source: i.source,
    due: i.dueAt ? israelTime(i.dueAt) : undefined,
    status: i.status,
    progress: i.progress,
    ...(i.progressSynced ? { progressIsReadOnly: true } : {}),
    ...(i.estimateHours !== null ? { estimateHours: i.estimateHours } : {}),
    ...(i.plannedMinutes ? { plannedMinutes: i.plannedMinutes } : {}),
  };
}

export function blockView(b: WorkBlock) {
  return { id: b.id, startsAt: israelTime(b.startsAt), endsAt: israelTime(b.endsAt), note: b.note ?? undefined, done: b.done };
}
