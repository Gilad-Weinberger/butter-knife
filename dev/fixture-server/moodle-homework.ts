/**
 * The fake Moodle's homework: assignment rules, course pages, files, uploading and handing in.
 * Everything lives in memory and is thrown away when the server stops.
 *
 *   GET /__moodle?assign=51&case=drafts     (dev) makes assignment 51 behave that way, and forgets what was handed in
 *
 * Cases: normal, drafts, late, closed, locked, not-open, team, text, types (.c only), one (1 file),
 * groups (a file group nobody knows), no-statement, replace (something was handed in before),
 * mismatch (Moodle keeps another file), timeout (saves, but never answers), refuse (says no), crash (saves, then answers with an error).
 */
import type { IncomingMessage, ServerResponse } from "node:http";

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
const HTML = Buffer.from("<!doctype html><script>document.title='ran'</script>not a pdf");

interface Stored {
  name: string;
  size: number;
}
interface HandedIn {
  status: "draft" | "submitted";
  modified: number;
  files: Stored[];
}
const cases = new Map<number, string>();
const handedIn = new Map<number, HandedIn>();
const areas = new Map<number, Stored[]>();
let nextArea = 7000;

const ASSIGNS = [
  { id: 11, cmid: 1101, course: 114, name: "HW 2", days: 3 },
  { id: 51, cmid: 5101, course: 124, name: "Wet HW 1", days: 10 },
  { id: 61, cmid: 6101, course: 141, name: "תרגיל 4", days: -2 },
];
const now = () => Math.floor(Date.now() / 1000);

const file = (origin: string, path: string, name: string, size = PDF.length) => ({
  type: "file",
  filename: name,
  filepath: "/",
  filesize: size,
  fileurl: `${origin}/webservice/pluginfile.php/${path}/${encodeURIComponent(name)}`,
  timemodified: 1_790_000_000,
});

type Mod = { id: number; name: string; modname: string; instance: number; uservisible: boolean; contents?: ReturnType<typeof file>[] };
const res = (id: number, name: string, ...contents: ReturnType<typeof file>[]): Mod => ({ id, name, modname: "resource", instance: id * 10, uservisible: true, contents });

function course(id: number, origin: string): Array<{ id: number; name: string; modules: Mod[] }> {
  const pdf = (item: number, name: string) => file(origin, `${item}/mod_resource/content/0`, name);
  const assign = (cmid: number, instance: number, name: string): Mod => ({ id: cmid, name, modname: "assign", instance, uservisible: true });
  if (id === 114)
    return [
      { id: 1, name: "General", modules: [res(1110, "Syllabus", pdf(1110, "syllabus.pdf"))] },
      {
        id: 2,
        name: "Homework",
        modules: [
          res(1111, "HW 1 questions", pdf(1111, "hw1.pdf")),
          res(1112, "HW 2 questions", pdf(1112, "גיליון 2.pdf")),
          assign(1101, 11, "HW 2"),
          res(1113, "HW 2 solution", pdf(1113, "hw2-solution.pdf")),
          { ...res(1114, "HW 2 hidden", pdf(1114, "hidden.pdf")), uservisible: false },
        ],
      },
      { id: 3, name: "Lectures", modules: [res(1115, "Lecture 2", pdf(1115, "lecture2.pdf"))] },
    ];
  if (id === 124)
    return [
      {
        id: 4,
        name: "Wet homework",
        modules: [
          assign(5101, 51, "Wet HW 1"),
          {
            id: 1241,
            name: "Wet HW 1 files",
            modname: "folder",
            instance: 9,
            uservisible: true,
            contents: [
              file(origin, "1241/mod_folder/content/0", "wet1.pdf"),
              file(origin, "1241/mod_folder/content/0", "main.c", 20),
              file(origin, "1241/mod_folder/content/0", "fake.pdf", HTML.length),
            ],
          },
        ],
      },
    ];
  if (id === 141) return [{ id: 5, name: "תרגילים", modules: [assign(6101, 61, "תרגיל 4"), res(1411, "תרגיל 4", pdf(1411, "ex4.pdf"))] }];
  // Two files that fit the quiz equally well: nothing may be guessed.
  if (id === 31)
    return [
      { id: 6, name: "Quizzes", modules: [res(1311, "Practice A", pdf(1311, "a.pdf")), { id: 3101, name: "Quiz 3", modname: "quiz", instance: 31, uservisible: true }, res(1312, "Practice B", pdf(1312, "b.pdf"))] },
    ];
  return [];
}

function assignment(a: (typeof ASSIGNS)[number], origin: string) {
  const c = cases.get(a.id) ?? "normal";
  const day = 86_400;
  const due = c === "late" || c === "closed" ? now() - day : now() + a.days * day;
  const conf = (plugin: string, name: string, value: string) => ({ plugin, subtype: "assignsubmission", name, value });
  return {
    id: a.id,
    cmid: a.cmid,
    course: a.course,
    name: a.name,
    duedate: due,
    cutoffdate: c === "closed" ? now() - 3600 : 0,
    allowsubmissionsfromdate: c === "not-open" ? now() + day : 0,
    submissiondrafts: c === "drafts" || c === "no-statement" ? 1 : 0,
    requiresubmissionstatement: c === "drafts" || c === "no-statement" ? 1 : 0,
    submissionstatement: c === "drafts" ? "<p>This is my own work &amp; nobody else's.</p>" : "",
    configs: [
      conf("file", "enabled", "1"),
      conf("file", "maxfilesubmissions", c === "one" ? "1" : "3"),
      conf("file", "maxsubmissionsizebytes", c === "one" ? "1000000" : "0"),
      conf("file", "filetypeslist", c === "types" ? ".c" : c === "groups" ? "strange_group" : ""),
      conf("comments", "enabled", "1"),
      ...(c === "text" ? [conf("onlinetext", "enabled", "1")] : []),
    ],
    introattachments: a.id === 61 ? [file(origin, "6101/mod_assign/introattachment/0", "הנחיות.pdf")] : [],
    introfiles: [],
  };
}

function status(id: number) {
  const c = cases.get(id) ?? "normal";
  const mine = handedIn.get(id);
  const submission = {
    status: mine?.status ?? "new",
    timemodified: mine?.modified ?? now(),
    plugins: [{ type: "file", fileareas: [{ area: "submission_files", files: (mine?.files ?? []).map((f) => ({ filename: f.name, filesize: f.size, fileurl: "x" })) }] }],
  };
  return {
    lastattempt: {
      [c === "team" ? "teamsubmission" : "submission"]: submission,
      submissionsenabled: true,
      locked: c === "locked",
      canedit: c !== "locked",
      cansubmit: c !== "locked",
      extensionduedate: null,
    },
    warnings: [],
  };
}

/** The web-service functions about homework. `undefined`: not one of them; `null`: never answers. */
export function homeworkFunction(fn: string, form: URLSearchParams, origin: string): unknown {
  const id = Number(form.get("assignid") ?? form.get("assignmentid"));
  const c = cases.get(id) ?? "normal";
  switch (fn) {
    case "mod_assign_get_assignments": {
      const wanted = Number(form.get("courseids[0]"));
      return { courses: [{ id: wanted, assignments: ASSIGNS.filter((a) => a.course === wanted).map((a) => assignment(a, origin)) }], warnings: [] };
    }
    case "mod_assign_get_submission_status":
      return status(id);
    case "core_course_get_contents": {
      const sections = course(Number(form.get("courseid")), origin);
      if (form.get("options[0][name]") === "excludecontents") return sections.map((s) => ({ ...s, modules: s.modules.map(({ contents: _contents, ...m }) => m) }));
      const only = Number(form.get("options[0][value]"));
      return sections.map((s) => ({ ...s, modules: s.modules.filter((m) => m.id === only) })).filter((s) => s.modules.length > 0);
    }
    case "mod_assign_save_submission": {
      if (c === "refuse") return [{ item: "x", itemid: id, warningcode: "couldnotsavesubmission", message: "Could not save submission." }];
      const files = areas.get(Number(form.get("plugindata[files_filemanager]"))) ?? [];
      handedIn.set(id, {
        status: c === "drafts" ? "draft" : "submitted",
        modified: Math.max(now(), (handedIn.get(id)?.modified ?? 0) + 1),
        files: c === "mismatch" ? [{ name: "other.pdf", size: 1 }] : [...files],
      });
      if (c === "crash") return { exception: "dml_exception", errorcode: "dmlwriteexception", message: "Error writing to database" };
      return c === "timeout" ? null : [];
    }
    case "mod_assign_submit_for_grading": {
      const mine = handedIn.get(id);
      if (!mine || form.get("acceptsubmissionstatement") !== "1") return [{ warningcode: "submissionstatement", message: "Statement not accepted" }];
      mine.status = "submitted";
      return [];
    }
    default:
      return undefined;
  }
}

export const HOMEWORK_FUNCTIONS = ["mod_assign_get_assignments", "mod_assign_get_submission_status", "core_course_get_contents", "mod_assign_save_submission", "mod_assign_submit_for_grading"];

async function bytes(req: IncomingMessage): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 5_000_000) throw new Error("too large");
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

/** Uploads, course files and the case switch. False for anything else. */
export async function handleHomework(req: IncomingMessage, res: ServerResponse, url: URL, token: string): Promise<number | false> {
  const json = (body: unknown) => {
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(body));
    return 200;
  };
  const refused = () => json({ error: "Invalid token", errorcode: "invalidtoken" });
  if (url.pathname === "/__moodle") {
    const id = Number(url.searchParams.get("assign"));
    const c = url.searchParams.get("case") ?? "normal";
    cases.set(id, c);
    handedIn.delete(id);
    if (c === "replace") handedIn.set(id, { status: "submitted", modified: now() - 5000, files: [{ name: "old.pdf", size: 1234 }] });
    return json({ id, case: c });
  }
  if (url.pathname === "/webservice/upload.php" && req.method === "POST") {
    const form = await new Response(new Uint8Array(await bytes(req)), { headers: { "content-type": req.headers["content-type"] ?? "" } }).formData();
    if (form.get("token") !== token) return refused();
    const sent = form.get("file_1");
    if (!(sent instanceof File)) return json([]);
    const area = Number(form.get("itemid")) || ++nextArea;
    const files = areas.get(area) ?? [];
    // Moodle cleans names, and refuses the same one twice.
    const name = sent.name.replace(/[&]/g, "");
    if (files.some((f) => f.name === name)) return json([{ filename: name, errortype: "fileexist", error: "File exists" }]);
    areas.set(area, [...files, { name, size: sent.size }]);
    return json([{ component: "user", filearea: "draft", filename: name, itemid: area }]);
  }
  if (url.pathname.startsWith("/webservice/pluginfile.php/") && req.method === "POST") {
    if (new URLSearchParams((await bytes(req)).toString()).get("token") !== token) return refused();
    const body = url.pathname.endsWith("fake.pdf") ? HTML : url.pathname.endsWith(".c") ? Buffer.from("int main(){return 0;}") : PDF;
    res.writeHead(200, { "content-type": url.pathname.endsWith(".pdf") ? "application/pdf" : "text/plain", "content-length": body.length }).end(body);
    return 200;
  }
  return false;
}
