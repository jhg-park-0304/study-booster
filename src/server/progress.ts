/**
 * Keeps a lesson's progress (src/lesson/progress.ts) in the study folder, beside the lesson:
 *
 *   books/<book>/lessons/<concept>/progress.json     a book's lesson
 *   examples/<concept>/progress.json                 an example lesson of this repository
 *
 * Progress belongs to one version of a lesson file. When the lesson has been rewritten since, the old progress
 * is set aside under another name and the lesson starts again.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { progressFile, type LessonState, type ProgressFile } from "../lesson/progress.ts";
import { locate, type Places } from "./lessons.ts";

export function progressPath(places: Places, lesson: string): string {
  const parts = lesson.split("/");
  return parts[0] === "books" ? join(places.studyHome, "books", parts[1]!, "lessons", parts[2]!, "progress.json") : join(places.studyHome, "examples", parts[1]!, "progress.json");
}

/** A fingerprint of the lesson file as it is now, or null if there is no such lesson. */
export function lessonHash(places: Places, lesson: string): string | null {
  const file = locate(places, [...lesson.split("/"), "lesson.json"]);
  return file ? createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 16) : null;
}

/** The saved progress for the lesson as it is now. Null if there is none, or it is for an older version of the lesson, or unreadable. */
export function readProgress(places: Places, lesson: string): ProgressFile | null {
  const file = progressPath(places, lesson);
  if (!existsSync(file)) return null;
  try {
    const parsed = progressFile.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success && parsed.data.lessonHash === lessonHash(places, lesson) ? parsed.data : null;
  } catch { return null; }
}

const write = (file: string, data: ProgressFile) => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2) + "\n");
  renameSync(`${file}.tmp`, file);
};

/** Saves what the screen sent. What finishing did, and when the lesson was started, are kept from the file. */
export function writeProgress(places: Places, lesson: string, state: LessonState, patch: Partial<Pick<ProgressFile, "finish">> = {}): ProgressFile {
  const hash = lessonHash(places, lesson);
  if (!hash) throw new Error("no such lesson");
  const file = progressPath(places, lesson);
  const before = readProgress(places, lesson);
  // Progress on an older version of the lesson is kept under another name, not overwritten.
  if (!before && existsSync(file)) renameSync(file, file.replace(/\.json$/, `.before-${Date.now()}.json`));
  const now = new Date().toISOString();
  const data: ProgressFile = { version: 0, lesson, lessonHash: hash, startedAt: before?.startedAt ?? now, updatedAt: now, ...state, ...(before?.finish ? { finish: before.finish } : {}), ...patch };
  write(file, data);
  return data;
}

/** Sets a lesson's progress aside so that it starts again. */
export function clearProgress(places: Places, lesson: string): void {
  const file = progressPath(places, lesson);
  if (existsSync(file)) renameSync(file, file.replace(/\.json$/, `.before-${Date.now()}.json`));
}
