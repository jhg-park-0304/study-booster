/**
 * The local server's answers: lesson files under /lessons and the tutor under /api (src/tutor/protocol.ts).
 *
 * The server listens on this machine only, but a page from anywhere can still aim a request at it. So every
 * request must name this machine as its host, and a request that spends the learner's Claude usage must come
 * from the app's own page and carry JSON, which a page elsewhere cannot send without asking first.
 */
import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join } from "node:path";
import type { z } from "zod";
import { answer } from "../engine/answer.ts";
import { EngineError } from "../engine/claude.ts";
import { evaluate } from "../engine/evaluate.ts";
import { askRequest, evaluateRequest, progressRequest, restartRequest, type Failure, type Reached, type Saved, type Status } from "../tutor/protocol.ts";
import { statusOf, loadMap, MapError } from "../map/store.ts";
import { finishLesson, noteStage, unanswered } from "./finish.ts";
import { lessonIndex, locate, MIME, readLesson, type Places } from "./lessons.ts";
import { logEvent } from "./log.ts";
import { createRoutes } from "./routes.ts";
import { languageOf, readProfile, readSettings } from "./profile.ts";
import { langFrom } from "../lang.ts";
import { today } from "../review/cards.ts";
import { clearProgress, readProgress, writeProgress } from "./progress.ts";
import { findBlock, headingOf, screenText } from "./screen.ts";

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
const BODY_MAX = 64 * 1024;
/** A lesson's whole state: every try at every question and every side question. */
const STATE_MAX = 1024 * 1024;
/** Tutor calls allowed at once. Each one is a `claude` process. */
const AT_ONCE = 3;

const STATUS: Record<Failure["error"]["kind"], number> = {
  "bad-request": 400, "not-found": 404, off: 503, busy: 429, unfinished: 409, "not-installed": 503, "signed-out": 503, limit: 429, outdated: 503, offline: 503, timeout: 504, failed: 502, "bad-output": 502,
};

function send(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(body));
}
const fail = (res: ServerResponse, kind: Failure["error"]["kind"], message: string, reason?: string) => send(res, STATUS[kind], { error: { kind, message, ...(reason ? { reason } : {}) } } satisfies Failure);

/** A request the server will not carry out, with the reason the screen is given. */
class Refused extends Error {
  kind: Failure["error"]["kind"];
  reason?: string;
  constructor(kind: Failure["error"]["kind"], message: string, reason?: string) { super(message); this.kind = kind; this.reason = reason; }
}

function fromHere(req: IncomingMessage): boolean {
  const host = req.headers.host ?? "";
  if (!LOCAL.test(host)) return false;
  const { origin } = req.headers;
  if (origin !== undefined) { try { if (new URL(origin).host !== host) return false; } catch { return false; } }
  const site = req.headers["sec-fetch-site"];
  return site === undefined || site === "same-origin" || site === "none";
}

function body(req: IncomingMessage, max: number): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) { reject(new Error("the request is too large")); req.destroy(); } else chunks.push(chunk);
    });
    req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new Error("the request is not JSON")); } });
    req.on("error", reject);
  });
}

export type ServerOptions = Places & {
  /** `false` answers every tutor call with "off" and never starts Claude. */
  engine?: boolean;
  /** `false` keeps nothing in the study folder: no progress, no records, no cards. */
  saving?: boolean;
};

export function createApi(options: ServerOptions) {
  const places: Places = { appRoot: options.appRoot, studyHome: options.studyHome };
  // Everything the server and the tutor write follows the learner's language setting from here on.
  langFrom(languageOf(places));
  // A study folder with a profile and no language is from before there was a choice, and it was Korean. A check run
  // names none, so the page it opens keeps the language the check opened it in.
  const storedLanguage = () => (check ? undefined : readSettings(places).language ?? (readProfile(places) === null ? undefined : "ko"));
  // STUDY_CHECK=1 marks an automated check: no tutor, and the study folder is left as it is.
  const check = process.env.STUDY_CHECK === "1";
  const engineOn = options.engine ?? (!check && process.env.STUDY_ENGINE !== "off");
  const saving = options.saving ?? (!check && process.env.STUDY_SAVE !== "off");
  /**
   * Whether Claude Code is there to be used: installed, and signed in. Only `loggedIn` is read from what it says
   * about its sign-in. A Claude Code too old to say counts as signed in; a call will tell. A "no" is asked again
   * after a while, so installing or signing in does not need the server started again.
   */
  let found: Promise<"on" | "missing" | "signed-out"> | undefined;
  const engineState = () => (found ??= new Promise<"on" | "missing" | "signed-out">((resolve) => execFile("claude", ["--version"], { timeout: 10_000 }, (error) => {
    if (error) return resolve("missing");
    execFile("claude", ["auth", "status", "--json"], { timeout: 15_000 }, (_, stdout) => {
      try { resolve((JSON.parse(stdout) as { loggedIn?: boolean }).loggedIn === false ? "signed-out" : "on"); } catch { resolve("on"); }
    });
  })).then((state) => { if (state !== "on") setTimeout(() => { found = undefined; }, 15_000).unref(); return state; }));
  const isInstalled = async () => (await engineState()) === "on";
  let running = 0;

  /** The learner's own note about their work, for examples. Read each time: the tutor skills add to it. */
  const learner = () => {
    const file = join(places.studyHome, "learner", "profile.md");
    return existsSync(file) ? readFileSync(file, "utf8").slice(0, 6000) : undefined;
  };

  /**
   * Carries out one request that changes something or spends Claude usage: reads it, holds it to its shape, and
   * turns failures into answers. `needs` says what must be switched on for it.
   */
  async function act<S extends z.ZodType>(req: IncomingMessage, res: ServerResponse, needs: "engine" | "saving" | "none", shape: S, run: (input: z.output<S>, signal: AbortSignal) => Promise<unknown>) {
    if (req.method !== "POST") return fail(res, "bad-request", "use POST");
    if (!/^application\/json\b/.test(req.headers["content-type"] ?? "")) return fail(res, "bad-request", "send JSON");
    if (needs === "engine" && !engineOn) return fail(res, "off", "the tutor is switched off");
    if (needs === "saving" && !saving) return fail(res, "off", "nothing is saved in this run");
    let input: z.output<S>;
    try {
      const parsed = shape.safeParse(await body(req, needs === "saving" ? STATE_MAX : BODY_MAX));
      if (!parsed.success) return fail(res, "bad-request", parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; "));
      input = parsed.data;
    } catch (e) { return fail(res, "bad-request", (e as Error).message); }
    if (needs === "engine" && running >= AT_ONCE) return fail(res, "busy", "the tutor is still answering earlier questions");
    // A window that closes or moves on stops the call, so Claude is not left working for nobody.
    const gone = new AbortController();
    res.on("close", () => { if (!res.writableEnded) gone.abort(); });
    if (needs === "engine") running++;
    try {
      send(res, 200, await run(input, gone.signal));
    } catch (e) {
      if (gone.signal.aborted) return;
      if (e instanceof Refused) return fail(res, e.kind, e.message, e.reason);
      // Kept in the server's own log: the screen's sentence is gone as soon as the learner tries again.
      console.error(`${new Date().toISOString()} ${(req.url ?? "").split("?")[0]} ${e instanceof EngineError ? e.kind : "failed"}: ${(e as Error).message}`);
      if (e instanceof EngineError) return fail(res, e.kind, e.message);
      fail(res, "failed", (e as Error).message);
    } finally { if (needs === "engine") running--; }
  }

  const more = createRoutes({ places, engineOn, saving, isInstalled, learner, send, fail, act, refuse: (kind, message, reason) => new Refused(kind, message, reason) });

  /** Answers the request if it is one of ours. Resolves to false when it is not, so the caller can pass it on. */
  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const path = decodeURIComponent((req.url ?? "").split("?")[0]!);
    if (!path.startsWith("/lessons/") && !path.startsWith("/api/")) return false;
    if (!fromHere(req)) { fail(res, "bad-request", "this server answers only its own page"); return true; }

    if (path === "/lessons/index.json") {
      send(res, 200, lessonIndex(places).map((entry) => {
        // How far the learner has got in each lesson, for the list.
        const saved = saving ? readProgress(places, entry.path) : null;
        const lesson = saved && readLesson(places, entry.path);
        const reached: Reached | undefined = lesson ? { at: lesson.steps.findIndex((s) => s.id === saved!.step) + 1, of: lesson.steps.length, finished: saved!.finish !== undefined } : undefined;
        return { ...entry, reached };
      }));
      return true;
    }
    if (path.startsWith("/lessons/")) {
      const file = locate(places, path.slice("/lessons/".length).split("/").filter(Boolean));
      if (!file) { res.statusCode = 404; res.end("not found"); return true; }
      res.setHeader("Content-Type", MIME[extname(file)]!);
      res.end(readFileSync(file));
      return true;
    }

    if (path === "/api/status") {
      send(res, 200, { engine: !engineOn ? "off" : await engineState(), saving, folder: places.studyHome.replace(homedir(), "~"), language: storedLanguage() } satisfies Status);
      return true;
    }
    if (path === "/api/progress" && req.method === "GET") {
      const name = new URL(req.url ?? "", "http://localhost").searchParams.get("lesson") ?? "";
      const lesson = /^(examples|books\/[a-z0-9-]+)\/[a-z0-9-]+$/.test(name) ? readLesson(places, name) : null;
      if (!lesson) { fail(res, "not-found", "no such lesson"); return true; }
      const saved = saving ? readProgress(places, name) : null;
      let startAt: string | null = null;
      if (saving && !saved && name.startsWith("books/")) {
        try {
          const status = statusOf(loadMap(places.studyHome, lesson.meta.book).map, lesson.meta.concept)?.status;
          if (status?.state === "doing") startAt = lesson.steps.find((s) => s.stage >= status.stage)?.id ?? null;
        } catch (e) { if (!(e instanceof MapError)) throw e; }
      }
      const { step, visited, answers, asked, recalls } = saved ?? {};
      send(res, 200, { state: saved ? { step: step!, visited: visited!, answers: answers!, asked: asked!, ...(recalls ? { recalls } : {}) } : null, finish: saved?.finish ?? null, startAt, updatedAt: saved?.updatedAt ?? null } satisfies Saved);
      return true;
    }
    if (path === "/api/progress") {
      await act(req, res, "saving", progressRequest, async ({ lesson: name, state }) => {
        const lesson = readLesson(places, name);
        if (!lesson || !lesson.steps.some((s) => s.id === state.step)) throw new Refused("not-found", "no such lesson or screen");
        writeProgress(places, name, state);
        noteStage(places, name, lesson, state);
        return { ok: true };
      });
      return true;
    }
    if (path === "/api/finish") {
      await act(req, res, "saving", progressRequest, async ({ lesson: name, state }, signal) => {
        const lesson = readLesson(places, name);
        if (!lesson) throw new Refused("not-found", "no such lesson");
        const open = unanswered(lesson, state);
        if (open.length) throw new Refused("unfinished", `not answered yet: ${open.join(", ")}`);
        const saved = writeProgress(places, name, state);
        running++;
        try {
          const finish = await finishLesson(places, name, lesson, state, saved, { tutor: engineOn && (await isInstalled()), signal });
          if (!saved.finish) logEvent(places, { kind: "lesson-finished", lesson: name, right: finish.firstTry.right, total: finish.firstTry.total, on: today() });
          return finish;
        } finally { running--; }
      });
      return true;
    }
    if (path === "/api/restart") {
      await act(req, res, "saving", restartRequest, async ({ lesson: name }) => {
        if (!readLesson(places, name)) throw new Refused("not-found", "no such lesson");
        clearProgress(places, name);
        return { ok: true };
      });
      return true;
    }
    if (path === "/api/evaluate") {
      await act(req, res, "engine", evaluateRequest, async (input, signal) => {
        const lesson = readLesson(places, input.lesson);
        const found = lesson && findBlock(lesson, input.block);
        if (!lesson || !found || found.block.type !== "free") throw new Refused("not-found", "no such written question");
        const { step, block } = found;
        // What was on the screen above the question; the questions there were answered before this one could be.
        const above = new Set(step.blocks.flatMap((b) => ("id" in b && b.id ? [b.id] : [])));
        const { timing, ...evaluation } = await evaluate({
          question: { prompt: block.prompt, rubric: block.rubric, pitfalls: block.pitfalls, modelAnswer: block.modelAnswer },
          context: `${headingOf(lesson, step)}\n\n${screenText(step, above, block)}`.trim(),
          answer: input.answer,
          earlier: input.earlier,
          signal,
        });
        return { ...evaluation, ms: timing.ms };
      });
      return true;
    }
    if (path === "/api/ask") {
      await act(req, res, "engine", askRequest, async (input, signal) => {
        const lesson = readLesson(places, input.lesson);
        const step = lesson?.steps.find((s) => s.id === input.step);
        if (!lesson || !step) throw new Refused("not-found", "no such screen");
        const { reply, timing } = await answer({
          screen: `${headingOf(lesson, step)}\n\n${screenText(step, new Set(input.answered))}`,
          learner: learner(),
          question: input.question,
          earlier: input.earlier,
          signal,
        });
        return { reply, ms: timing.ms };
      });
      return true;
    }
    if (await more(path, req, res)) return true;
    fail(res, "not-found", "no such address");
    return true;
  };
}
