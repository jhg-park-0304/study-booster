/**
 * The local server: the built screen, the lesson files and the tutor, on one fixed address.
 *
 *   pnpm build && pnpm start        http://localhost:4300
 *
 * It listens on this machine only. The address and the study folder are in address.ts.
 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { APP_ROOT, PORT, STUDY_HOME, URL } from "./address.ts";
import { createApi } from "./api.ts";
import { startReviewNotices } from "./notify.ts";

const DIST = join(APP_ROOT, "dist");
const HOST = "127.0.0.1";
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2",
};

if (!existsSync(join(DIST, "index.html"))) {
  console.error("The screen has not been built yet. Run `pnpm build` first.");
  process.exit(1);
}

const api = createApi({ appRoot: APP_ROOT, studyHome: STUDY_HOME });
startReviewNotices({ appRoot: APP_ROOT, studyHome: STUDY_HOME });

const server = createServer(async (req, res) => {
  try {
    if (await api(req, res)) return;
    // A page elsewhere must not be able to read this machine's files by pointing a name at it.
    if (!LOCAL.test(req.headers.host ?? "") || (req.method !== "GET" && req.method !== "HEAD")) { res.statusCode = 400; return void res.end("bad request"); }
    const path = decodeURIComponent((req.url ?? "/").split("?")[0]!);
    let file = resolve(DIST, `.${path}`);
    if (!file.startsWith(DIST + sep) && file !== DIST) { res.statusCode = 404; return void res.end("not found"); }
    // The app is one page: any address that is not a file opens it.
    if (!existsSync(file) || !statSync(file).isFile()) {
      if (extname(path)) { res.statusCode = 404; return void res.end("not found"); }
      file = join(DIST, "index.html");
    }
    res.setHeader("Content-Type", TYPES[extname(file)] ?? "application/octet-stream");
    // Built files under assets/ carry a hash of their contents in the name; everything else is asked for again each time.
    res.setHeader("Cache-Control", file.startsWith(join(DIST, "assets") + sep) ? "public, max-age=31536000, immutable" : "no-cache");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "HEAD") return void res.end();
    createReadStream(file).pipe(res);
  } catch (e) {
    if (!res.headersSent) res.statusCode = 500;
    res.end("server error");
    console.error(e);
  }
});

server.on("error", (e: NodeJS.ErrnoException) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} is in use. Study Booster may already be running: ${URL}` : e.message);
  process.exit(1);
});
server.listen(PORT, HOST, () => console.log(`Study Booster  ${URL}  (study folder: ${STUDY_HOME})`));
for (const signal of ["SIGINT", "SIGTERM"] as const) process.on(signal, () => server.close(() => process.exit(0)));
