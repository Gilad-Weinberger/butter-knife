import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "@/server/auth/session";
import { assignmentText } from "@/server/services/planning.service";

const ID = "22222222-2222-4222-8222-222222222222";
const session = (answer: { data: string | null; error: { code: string } | null }) => {
  const rpc = vi.fn().mockResolvedValue(answer);
  return { rpc, session: { userId: "u", email: null, accessToken: "", db: { rpc } } as unknown as Session };
};

/** Staff's text goes only to a student whose own connection delivered it. The rule itself is checked in supabase/tests/rls.sql. */
describe("assignmentText", () => {
  it("asks the database, which decides who gets it", async () => {
    const s = session({ data: "<p>text</p>", error: null });
    expect(await assignmentText(s.session, ID)).toBe("<p>text</p>");
    expect(s.rpc).toHaveBeenCalledWith("assignment_text", { p_assignment_id: ID });
  });

  it("shows nothing when the student's own feeds didn't report it, or the check fails", async () => {
    expect(await assignmentText(session({ data: null, error: null }).session, ID)).toBeNull();
    expect(await assignmentText(session({ data: null, error: { code: "PGRST202" } }).session, ID)).toBeNull();
  });

  it("is the only way the text is read in the services", () => {
    const src = readFileSync("server/services/planning.service.ts", "utf8");
    expect(src).not.toMatch(/assignments"\)\s*\.select\("\*"\)/);
    expect(src).not.toMatch(/a\.description_html/);
  });
});
