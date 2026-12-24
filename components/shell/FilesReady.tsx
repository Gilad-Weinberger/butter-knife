"use client";
import { useFilesReady } from "@/lib/api-client/moodle-queries";

/** Draws nothing: has every assignment's files ready before its popup opens. */
export function FilesReady() {
  useFilesReady();
  return null;
}
