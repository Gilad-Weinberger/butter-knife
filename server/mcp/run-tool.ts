import "server-only";
import type { CallToolResult } from "@modelcontextprotocol/server";
import type { AppSession } from "../auth/session";
import { AppError, isAppError } from "../http/errors";
import { enforceUserLimits } from "../http/rate-limit";
import { track } from "../observability/analytics";
import { hashId, type Logger } from "../observability/logger";
import { errorText } from "./format";
import { CALL_LIMITS, MAX_RESULT_CHARS, TOOL_TIMEOUT_MS, WRITE_LIMITS } from "./limits";

export interface ToolContext {
  session: AppSession;
  log: Logger;
}

const failed = (text: string): CallToolResult => ({ isError: true, content: [{ type: "text", text }] });

/**
 * The one way a tool runs: count it, give it ten seconds, cap its answer, log it, and turn
 * errors into a sentence. Arguments and results are never logged.
 */
export async function runTool(ctx: ToolContext, tool: { name: string; write: boolean }, work: () => Promise<unknown>): Promise<CallToolResult> {
  const started = Date.now();
  const done = (outcome: string, result: CallToolResult) => {
    ctx.log.info("mcp.tool", { tool: tool.name, user: hashId(ctx.session.userId), outcome, ms: Date.now() - started });
    track(ctx.session, "claude_tool_used", { tool: tool.name, write: tool.write, outcome, ms: Date.now() - started });
    return result;
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await enforceUserLimits(ctx.session.userId, tool.write ? [...CALL_LIMITS, ...WRITE_LIMITS] : CALL_LIMITS);
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), TOOL_TIMEOUT_MS);
    });
    const value = await Promise.race([work().then((v) => ({ v })), timeout]);
    if (value === "timeout") {
      return done("timeout", failed(tool.write ? "This took too long. The change may still have been saved: check before trying again." : "This took too long. Try again, or ask for less at once."));
    }
    const text = JSON.stringify(value.v);
    if (text.length > MAX_RESULT_CHARS) return done("too_large", failed("The answer is too long. Ask for a shorter range or fewer items."));
    return done("ok", { content: [{ type: "text", text }] });
  } catch (e) {
    if (isAppError(e)) return done(e.code, failed(errorText(e)));
    ctx.log.error("mcp.tool_failed", { tool: tool.name, error: e instanceof Error ? `${e.name}: ${e.message}` : String(e) });
    return done("internal", failed(errorText(new AppError("internal"))));
  } finally {
    clearTimeout(timer);
  }
}
