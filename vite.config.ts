import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve, sep } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

const APP_ROOT = import.meta.dirname;
const STUDY_HOME = resolve(process.env.STUDY_HOME ?? join(APP_ROOT, "..", "personal"));
const MIME: Record<string, string> = { ".json": "application/json", ".html": "text/html" };

/**
 * Serves lesson folders to the screen during development.
 *
 *   /lessons/index.json                  every lesson found, with the book it belongs to
 *   /lessons/examples/<concept>/...      examples/ in this repository
 *   /lessons/books/<book>/<concept>/...  the personal folder's books/<book>/lessons/<concept>/
 *   /lessons/_check/...                  the folder named by LESSON_CHECK_DIR, for checking one lesson anywhere
 *
 * M2 replaces this with the local server.
 */
function lessons(): Plugin {
  const dirs = (root: string) => (existsSync(root) ? readdirSync(root).filter((n) => statSync(join(root, n)).isDirectory()) : []);
  /** A book's name is the first heading of its map, up to the dash. */
  const bookTitle = (book: string) => {
    const map = join(STUDY_HOME, "books", book, "map.md");
    const heading = existsSync(map) ? /^#\s+(.+)$/m.exec(readFileSync(map, "utf8"))?.[1] : undefined;
    return heading?.split(/\s+[—–-]\s+/)[0]?.trim() || book;
  };
  const describe = (path: string, dir: string, group: string) => {
    const file = join(dir, "lesson.json");
    if (!existsSync(file)) return [];
    let title = path, chapter: string | undefined;
    try { ({ title = path, chapter } = JSON.parse(readFileSync(file, "utf8")).meta); } catch { /* listed anyway; the screen reports the error */ }
    return [{ path, title, chapter, group }];
  };
  /** A book's lessons in the book's order, by the number in "6장". */
  const byChapter = (a: { chapter?: string; path: string }, b: { chapter?: string; path: string }) =>
    (parseInt(a.chapter ?? "", 10) || Infinity) - (parseInt(b.chapter ?? "", 10) || Infinity) || a.path.localeCompare(b.path);
  const index = () => [
    ...dirs(join(STUDY_HOME, "books")).flatMap((book) =>
      dirs(join(STUDY_HOME, "books", book, "lessons")).flatMap((c) =>
        describe(`books/${book}/${c}`, join(STUDY_HOME, "books", book, "lessons", c), bookTitle(book))).sort(byChapter)),
    ...dirs(join(APP_ROOT, "examples")).flatMap((c) => describe(`examples/${c}`, join(APP_ROOT, "examples", c), "예시")),
  ];
  const locate = (parts: string[]) => {
    const [kind, ...rest] = parts;
    const base = kind === "_check" && process.env.LESSON_CHECK_DIR ? resolve(process.env.LESSON_CHECK_DIR)
      : kind === "examples" ? join(APP_ROOT, "examples")
      : kind === "books" && rest.length >= 2 ? join(STUDY_HOME, "books", rest.shift()!, "lessons")
      : null;
    if (!base) return null;
    const file = resolve(base, ...rest);
    // Reject anything that climbs out of the lesson folders.
    return file.startsWith(base + sep) && extname(file) in MIME && existsSync(file) ? file : null;
  };
  return {
    name: "study-booster-lessons",
    configureServer(server) {
      server.middlewares.use("/lessons", (req, res) => {
        const path = decodeURIComponent((req.url ?? "").split("?")[0]!);
        if (path === "/index.json") {
          res.setHeader("Content-Type", "application/json");
          return res.end(JSON.stringify(index()));
        }
        const file = locate(path.split("/").filter(Boolean));
        if (!file) { res.statusCode = 404; return res.end("not found"); }
        res.setHeader("Content-Type", MIME[extname(file)]!);
        res.end(readFileSync(file));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), lessons()],
  server: { port: 4310, strictPort: true },
});
