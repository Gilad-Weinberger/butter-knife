import "server-only";
import { z } from "zod";
import { PatchStateBody, PutNotesBody } from "@/shared/contracts/planning";
import { getItem, getNotes, parseIfMatch, patchState, putNotes, suggestSlots } from "../services/planning.service";
import { reply } from "./respond";
import { route } from "./route";

/**
 * Assignments and custom tasks share their sub-resources (detail, state, notes,
 * suggested slots). These builders keep the two route trees identical.
 */
type Kind = "assignment" | "task";
type Params = { id: string };
const Id = z.object({ id: z.uuid() });

function ref(kind: Kind, params: Params) {
  const parsed = Id.safeParse(params);
  return { kind, id: parsed.success ? parsed.data.id : "00000000-0000-0000-0000-000000000000" };
}

export const itemRoutes = (kind: Kind) => ({
  detail: route<undefined, undefined, true, Params>({}, async ({ session, params }) => {
    const item = await getItem(session, ref(kind, params));
    return reply(item, { headers: { etag: `"${item.version}"` } });
  }),

  state: route<typeof PatchStateBody, undefined, true, Params>(
    { body: PatchStateBody, rateLimit: { name: "state.patch", max: 120, windowSeconds: 60 } },
    async ({ session, params, body, request }) => {
      const result = await patchState(session, ref(kind, params), body, parseIfMatch(request.headers.get("if-match")));
      return reply(result, { headers: { etag: `"${result.version}"` } });
    },
  ),

  getNotes: route<undefined, undefined, true, Params>({}, async ({ session, params }) => {
    const notes = await getNotes(session, ref(kind, params));
    return reply(notes, { headers: { etag: `"${notes.version}"` } });
  }),

  putNotes: route<typeof PutNotesBody, undefined, true, Params>(
    { body: PutNotesBody, maxBytes: 210 * 1024, rateLimit: { name: "notes.put", max: 120, windowSeconds: 60 } },
    async ({ session, params, body }) => {
      const notes = await putNotes(session, ref(kind, params), body.doc, body.version);
      return reply(notes, { headers: { etag: `"${notes.version}"` } });
    },
  ),

  slots: route<undefined, undefined, true, Params>(
    { rateLimit: { name: "slots", max: 60, windowSeconds: 60 } },
    async ({ session, params }) => reply(await suggestSlots(session, ref(kind, params))),
  ),
});
