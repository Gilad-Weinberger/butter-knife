"use client";
import { useEffect, useRef, useState } from "react";
import { uploadImage } from "@/lib/api-client/feedback-queries";
import { ApiError } from "@/lib/api-client/fetcher";
import { UnreadableImageError, shrinkImage } from "@/lib/image-shrink";
import { IMAGES_MAX } from "@/shared/contracts/feedback";

export interface Picture {
  key: string;
  file: Blob;
  /** Shown while it uploads and after. */
  url: string;
  state: "busy" | "done" | "failed" | "tooMany" | "unreadable";
  id?: string;
}

/** Pictures of a form being written: each one is made smaller and uploaded as soon as it's added. */
export function usePictures() {
  const [pictures, setPictures] = useState<Picture[]>([]);
  const running = useRef(new Map<string, AbortController>());
  const urls = useRef(new Set<string>());
  const left = useRef(false);

  // Next hides a page that is left and keeps its form: the previews are made again on the way back.
  // Uploads just go on; one that nobody sends is deleted by the daily cleanup.
  useEffect(() => {
    const shown = urls.current;
    if (left.current) {
      left.current = false;
      setPictures((xs) =>
        xs.map((x) => {
          const url = URL.createObjectURL(x.file);
          shown.add(url);
          return { ...x, url };
        }),
      );
    }
    return () => {
      left.current = true;
      for (const url of shown) URL.revokeObjectURL(url);
      shown.clear();
    };
  }, []);

  const patch = (key: string, p: Partial<Picture>) => setPictures((xs) => xs.map((x) => (x.key === key ? { ...x, ...p } : x)));

  const upload = async (key: string, file: Blob) => {
    const job = new AbortController();
    running.current.set(key, job);
    patch(key, { state: "busy" });
    try {
      const { id } = await uploadImage(await shrinkImage(file), job.signal);
      patch(key, { state: "done", id });
    } catch (e) {
      if (!job.signal.aborted) patch(key, { state: e instanceof UnreadableImageError ? "unreadable" : e instanceof ApiError && e.status === 429 ? "tooMany" : "failed" });
    } finally {
      running.current.delete(key);
    }
  };

  /** Returns whether some didn't fit. */
  const add = (files: Iterable<File>): boolean => {
    // Some systems give a picture no type at all (HEIC): opening it decides.
    const all = [...files].filter((f) => f.type === "" || f.type.startsWith("image/"));
    const room = IMAGES_MAX - pictures.length;
    const added = all.slice(0, Math.max(0, room)).map((file): Picture => {
      const url = URL.createObjectURL(file);
      urls.current.add(url);
      return { key: crypto.randomUUID(), file, url, state: "busy" };
    });
    setPictures((xs) => [...xs, ...added]);
    for (const p of added) void upload(p.key, p.file);
    return all.length > added.length;
  };

  const drop = (p: Picture) => {
    running.current.get(p.key)?.abort();
    URL.revokeObjectURL(p.url);
    urls.current.delete(p.url);
  };

  return {
    pictures,
    add,
    remove: (p: Picture) => {
      drop(p);
      setPictures((xs) => xs.filter((x) => x.key !== p.key));
    },
    retry: (p: Picture) => void upload(p.key, p.file),
    clear: () => {
      pictures.forEach(drop);
      setPictures([]);
    },
    ids: pictures.flatMap((p) => (p.state === "done" && p.id ? [p.id] : [])),
    /** Not all are ready to send: wait for them, or remove the ones that failed. */
    waiting: pictures.some((p) => p.state !== "done"),
  };
}
export type Pictures = ReturnType<typeof usePictures>;
