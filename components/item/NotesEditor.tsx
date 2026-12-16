"use client";
import "katex/dist/katex.min.css";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import Mathematics from "@tiptap/extension-mathematics";
import { Placeholder } from "@tiptap/extensions";
import { EditorContent, useEditor, type JSONContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useQueryClient } from "@tanstack/react-query";
import { del, get, set } from "idb-keyval";
import { Bold, Code, Heading2, Italic, List, ListChecks, ListOrdered, Sigma } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { ApiError } from "@/lib/api-client/fetcher";
import { fetchNotes, qk, saveNotes, useNotes, type ItemKind } from "@/lib/api-client/queries";

type SaveState = "idle" | "saving" | "saved" | "offline" | "error" | "conflict";
const AUTOSAVE_MS = 800;

/**
 * Personal notes (PRD FR-NOTES): Tiptap with headings, checklists, links, inline
 * math and code; each block picks its own direction (CSS unicode-bidi: plaintext).
 * Autosaves after 800 ms; offline edits wait in IndexedDB; a save that loses a race
 * with another tab offers "keep both".
 */
export function NotesEditor({ kind, id }: { kind: ItemKind; id: string }) {
  const notes = useNotes(kind, id);
  if (notes.isPending) return <div className="h-48 animate-pulse rounded-tile bg-paper" />;
  if (notes.isError) return <NotesError onRetry={() => notes.refetch()} />;
  return <Editor kind={kind} id={id} initialDoc={(notes.data.doc as JSONContent | null) ?? null} initialVersion={notes.data.version} />;
}

function NotesError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("notes");
  return (
    <p role="alert" className="rounded-tile bg-overdue-tint p-3 text-overdue-ink">
      {t("loadError")}{" "}
      <button type="button" onClick={onRetry} className="underline">
        {t("retry")}
      </button>
    </p>
  );
}

function Editor({ kind, id, initialDoc, initialVersion }: { kind: ItemKind; id: string; initialDoc: JSONContent | null; initialVersion: number }) {
  const t = useTranslations("notes");
  const qc = useQueryClient();
  const version = useRef(initialVersion);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<SaveState>("idle");
  const [conflictDoc, setConflictDoc] = useState<{ server: JSONContent | null; serverVersion: number } | null>(null);
  const queueKey = `cfpp-notes:${kind}:${id}`;

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ link: { openOnClick: false, autolink: true, protocols: ["https", "http", "mailto"] } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Mathematics,
      Placeholder.configure({ placeholder: t("placeholder") }),
    ],
    content: initialDoc ?? undefined,
    editorProps: { attributes: { class: "cfpp-notes min-h-48 outline-none", "aria-label": t("label") } },
    onUpdate: ({ editor: e }) => {
      if (timer.current) clearTimeout(timer.current);
      setState("saving");
      timer.current = setTimeout(() => void save(e.getJSON()), AUTOSAVE_MS);
    },
  });

  const save = async (doc: JSONContent) => {
    try {
      const res = await saveNotes(kind, id, doc, version.current);
      version.current = res.version;
      qc.setQueryData(qk.notes(kind, id), res);
      await del(queueKey).catch(() => undefined);
      setState("saved");
    } catch (e) {
      if (e instanceof ApiError && e.code === "version_conflict") {
        const server = await fetchNotes(kind, id).catch(() => null);
        if (server) qc.setQueryData(qk.notes(kind, id), server);
        setConflictDoc({ server: (server?.doc as JSONContent | null) ?? null, serverVersion: server?.version ?? version.current });
        setState("conflict");
      } else if (!(e instanceof ApiError)) {
        await set(queueKey, { doc, version: version.current }).catch(() => undefined);
        setState("offline");
      } else {
        setState("error");
      }
    }
  };

  // Retry queued offline edits when the connection returns (and on mount).
  useEffect(() => {
    const flush = async () => {
      const queued = await get<{ doc: JSONContent; version: number }>(queueKey).catch(() => undefined);
      if (queued) {
        version.current = Math.max(version.current, queued.version);
        await save(queued.doc);
      }
    };
    void flush();
    window.addEventListener("online", flush);
    return () => window.removeEventListener("online", flush);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queueKey]);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const keepBoth = async () => {
    if (!editor || !conflictDoc) return;
    const mine = editor.getJSON();
    const merged: JSONContent = {
      type: "doc",
      content: [
        ...(conflictDoc.server?.content ?? []),
        { type: "paragraph", content: [{ type: "text", text: t("fromThisTab") }] },
        ...(mine.content ?? []),
      ],
    };
    version.current = conflictDoc.serverVersion;
    editor.commands.setContent(merged, { emitUpdate: false });
    setConflictDoc(null);
    setState("saving");
    await save(merged);
  };

  const useTheirs = () => {
    if (!editor || !conflictDoc) return;
    version.current = conflictDoc.serverVersion;
    editor.commands.setContent(conflictDoc.server ?? "", { emitUpdate: false });
    setConflictDoc(null);
    setState("saved");
  };

  const btn = (label: string, active: boolean, onClick: () => void, icon: React.ReactNode) => (
    <button type="button" aria-label={label} title={label} aria-pressed={active} onClick={onClick} className="grid size-8 place-items-center rounded-pill text-muted hover:bg-paper aria-pressed:bg-ink aria-pressed:text-bg">
      {icon}
    </button>
  );

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-1 border-b border-line pb-2" role="toolbar" aria-label={t("toolbar")}>
        {editor && (
          <>
            {btn(t("heading"), editor.isActive("heading", { level: 2 }), () => editor.chain().focus().toggleHeading({ level: 2 }).run(), <Heading2 className="size-4" />)}
            {btn(t("bold"), editor.isActive("bold"), () => editor.chain().focus().toggleBold().run(), <Bold className="size-4" />)}
            {btn(t("italic"), editor.isActive("italic"), () => editor.chain().focus().toggleItalic().run(), <Italic className="size-4" />)}
            {btn(t("bullets"), editor.isActive("bulletList"), () => editor.chain().focus().toggleBulletList().run(), <List className="size-4" />)}
            {btn(t("numbers"), editor.isActive("orderedList"), () => editor.chain().focus().toggleOrderedList().run(), <ListOrdered className="size-4" />)}
            {btn(t("checklist"), editor.isActive("taskList"), () => editor.chain().focus().toggleTaskList().run(), <ListChecks className="size-4" />)}
            {btn(t("code"), editor.isActive("code"), () => editor.chain().focus().toggleCode().run(), <Code className="size-4" />)}
            {btn(t("math"), editor.isActive("inlineMath"), () => {
              const latex = window.prompt(t("mathPrompt"), "x^2");
              if (latex) editor.chain().focus().insertInlineMath({ latex }).run();
            }, <Sigma className="size-4" />)}
          </>
        )}
        <span className="ms-auto text-meta text-muted" role="status" aria-live="polite">
          {state === "saving" ? t("saving") : state === "saved" ? t("saved") : state === "offline" ? t("offline") : state === "error" ? t("error") : ""}
        </span>
      </div>
      <EditorContent editor={editor} />
      {conflictDoc && (
        <div role="alertdialog" aria-label={t("conflictTitle")} className="mt-3 rounded-tile bg-accent-soft p-3 text-accent-ink">
          <p className="font-semibold">{t("conflictTitle")}</p>
          <p className="text-meta">{t("conflictBody")}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={keepBoth} className="rounded-pill bg-ink px-3 py-1 text-meta font-semibold text-bg">
              {t("keepBoth")}
            </button>
            <button type="button" onClick={useTheirs} className="rounded-pill bg-surface px-3 py-1 text-meta font-semibold">
              {t("useTheirs")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
