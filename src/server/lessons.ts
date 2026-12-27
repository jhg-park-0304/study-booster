/**
 * Where lessons live on disk, and how the server finds one.
 *
 *   examples/<concept>        examples/ in this repository
 *   books/<book>/<concept>    the study folder's books/<book>/lessons/<concept>/
 *   _check/...                the folder named by LESSON_CHECK_DIR, for checking one lesson anywhere
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import { checkReferences } from "../lesson/refs.ts";
import { lesson as lessonSchema, type Lesson } from "../lesson/schema.ts";
import { tr } from "../lang.ts";

/** `appRoot` is this repository; `studyHome` is the learner's own folder (profile, books, records). */
export type Places = { appRoot: string; studyHome: string };
export type Entry = { path: string; title: string; chapter?: string; group: string };

export const MIME: Record<string, string> = { ".json": "application/json", ".html": "text/html" };

const dirs = (root: string) => (existsSync(root) ? readdirSync(root).filter((n) => statSync(join(root, n)).isDirectory()) : []);

/** A book's name comes from its map (src/map/schema.ts). A book without a readable map is listed by its folder name. */
function bookTitle({ studyHome }: Places, book: string): string {
  try { return String(JSON.parse(readFileSync(join(studyHome, "books", book, "map.json"), "utf8")).book.title || book); } catch { return book; }
}

function describe(path: string, dir: string, group: string): Entry[] {
  const file = join(dir, "lesson.json");
  if (!existsSync(file)) return [];
  let title = path, chapter: string | undefined;
  try { ({ title = path, chapter } = JSON.parse(readFileSync(file, "utf8")).meta); } catch { /* listed anyway; the screen reports the error */ }
  return [{ path, title, chapter, group }];
}

/** A book's lessons in the book's order, by the number in "6장". */
const byChapter = (a: Entry, b: Entry) =>
  (parseInt(a.chapter ?? "", 10) || Infinity) - (parseInt(b.chapter ?? "", 10) || Infinity) || a.path.localeCompare(b.path);

/** Every lesson found, with the book it belongs to. */
export function lessonIndex(places: Places): Entry[] {
  const books = join(places.studyHome, "books");
  return [
    ...dirs(books).flatMap((book) =>
      dirs(join(books, book, "lessons")).flatMap((c) => describe(`books/${book}/${c}`, join(books, book, "lessons", c), bookTitle(places, book))).sort(byChapter)),
    ...dirs(join(places.appRoot, "examples")).flatMap((c) => describe(`examples/${c}`, join(places.appRoot, "examples", c), tr("예시", "Examples"))),
  ];
}

/** The file a lesson path names, or null. Nothing outside the lesson folders can be named. */
export function locate(places: Places, parts: string[]): string | null {
  const [kind, ...rest] = parts;
  const base = kind === "_check" && process.env.LESSON_CHECK_DIR ? resolve(process.env.LESSON_CHECK_DIR)
    : kind === "examples" ? join(places.appRoot, "examples")
    : kind === "books" && rest.length >= 2 ? join(places.studyHome, "books", rest.shift()!, "lessons")
    : null;
  if (!base) return null;
  const file = resolve(base, ...rest);
  return file.startsWith(base + sep) && extname(file) in MIME && existsSync(file) ? file : null;
}

/** A lesson by its path ("books/ddia/replication-lag"), held to the same checks as the screen. Null if it is missing or invalid. */
export function readLesson(places: Places, path: string): Lesson | null {
  const file = locate(places, [...path.split("/"), "lesson.json"]);
  if (!file) return null;
  try {
    const parsed = lessonSchema.safeParse(JSON.parse(readFileSync(file, "utf8")));
    return parsed.success && checkReferences(parsed.data, () => true).length === 0 ? parsed.data : null;
  } catch { return null; }
}
