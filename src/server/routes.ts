/**
 * The answers behind the home, review and map screens, lesson generation, the learner's profile and settings,
 * and adding a book (src/tutor/protocol.ts). The lesson screen's own answers are in api.ts.
 */
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import type { z } from "zod";
import { gradeKnown, knownQuestions, type KnownQuestion } from "../engine/known.ts";
import { draftFromFiles, draftMap, outlineBook, type SourceDraft } from "../engine/outline.ts";
import { moveConcept, orderOf, setDepth } from "../map/edit.ts";
import { conceptsOf, STUDIED, type BookMap } from "../map/schema.ts";
import { loadMap, MapError, saveMap, validateMap } from "../map/store.ts";
import { dueCards, loadCards, storeFile, today } from "../review/cards.ts";
import {
  bookRequest, cardAnswerRequest, cardRequest, cardSelfRequest, depthRequest, draftRequest, flagRequest, generateRequest, jobRequest, knownAnswerRequest, knownRequest, moveRequest,
  openedRequest, outlineRequest, profileRequest, sourceDraftRequest, type Failure, type KnownOutcome, type Reached,
} from "../tutor/protocol.ts";
import { assembleFromFiles, assembleMap, bookExists, createBook, mergeDrafts, slugFor } from "./books.ts";
import { homeOf } from "./home.ts";
import { createJobs } from "./jobs.ts";
import { createPrepare, type Prepare } from "./prepare.ts";
import { lessonIndex, readLesson, type Places } from "./lessons.ts";
import { logEvent } from "./log.ts";
import { readProfile, readSettings, settingsShape, writeProfile, writeSettings } from "./profile.ts";
import { readProgress } from "./progress.ts";
import { readRecord, recordPath, type RecordText } from "./record.ts";
import { createReview, dueToday } from "./review.ts";
import { adopt, forDraft, holds, receive, SourceError, waiting } from "./sources.ts";
import { tr } from "../lang.ts";

/** GET /api/record: a concept's study record and where it stands. */
export type ConceptRecord = RecordText & {
  book: string; chapter: string; title: string;
  /** The day the concept was finished, if it is. */
  done: string | null;
  /** The concept's lesson, if there is one, and whether the learner has been into it. */
  lesson: string | null; opened: boolean;
};

type Kind = Failure["error"]["kind"];
export type Context = {
  places: Places;
  engineOn: boolean;
  saving: boolean;
  isInstalled: () => Promise<boolean>;
  learner: () => string | undefined;
  send: (res: ServerResponse, status: number, body: unknown) => void;
  fail: (res: ServerResponse, kind: Kind, message: string, reason?: string) => void;
  refuse: (kind: Kind, message: string, reason?: string) => Error;
  act: <S extends z.ZodType>(req: IncomingMessage, res: ServerResponse, needs: "engine" | "saving" | "none", shape: S, run: (input: z.output<S>, signal: AbortSignal) => Promise<unknown>) => Promise<void>;
};

export function createRoutes(ctx: Context) {
  const { places, engineOn, saving, send, fail, refuse, act } = ctx;
  const review = createReview(places);
  const jobs = createJobs(places);
  const tutor = async () => engineOn && (await ctx.isInstalled());
  // Writing ahead is the app's own doing, so a check run, a run that saves nothing and STUDY_PREPARE=off all leave it out.
  const prepare = saving && process.env.STUDY_PREPARE !== "off" ? createPrepare(places, jobs, async () => process.env.STUDY_GENERATE_CMD !== undefined || (await tutor())) : null;
  const hasLesson = (() => { let at = 0, paths = new Set<string>(); return (book: string, concept: string) => { if (Date.now() - at > 2000) { paths = new Set(lessonIndex(places).map((e) => e.path)); at = Date.now(); } return paths.has(`books/${book}/${concept}`); }; })();
  /** Runs a step on a map; a map that would break its rules becomes a refusal the screen can show. */
  const onMap = <T>(run: () => T): T => { try { return run(); } catch (e) { if (e instanceof MapError) throw refuse("bad-request", [e.message, ...e.issues.filter((i) => i.level !== "warning").map((i) => `${i.path}: ${i.message}`)].join("; ")); throw e; } };

  /** Runs a step on waiting files; a set that cannot be used becomes a refusal with its reason. */
  const onFiles = <T>(run: () => T): T => { try { return run(); } catch (e) { if (e instanceof SourceError) throw refuse("bad-request", e.message, e.reason); throw e; } };

  /** When each lesson was last opened, so that one sitting is logged once. */
  const opened = new Map<string, number>();
  const OPENED_APART_MS = 30 * 60_000;
  /** The questions of a check that is open, kept here so that the points they are marked by never reach the screen. */
  const checks = new Map<string, { at: number; about: { book: string; chapter: string; title: string; why: string }; questions: KnownQuestion[] }>();
  const CHECK_KEPT_MS = 60 * 60_000;
  /** A concept that is in the plan and not yet started: the only kind a check is for. */
  const unstarted = (book: string, slug: string) => {
    const map = onMap(() => loadMap(places.studyHome, book).map);
    for (const part of map.parts) for (const chapter of part.chapters) for (const concept of chapter.concepts) {
      if (concept.slug !== slug) continue;
      if (!STUDIED.includes(concept.depth) || (concept.status && concept.status.state !== "todo")) break;
      return { book: map.book.title, chapter: `${chapter.number}. ${chapter.title}`, title: concept.title, why: concept.why };
    }
    throw refuse("not-found", "no such concept waiting to be studied in this book");
  };

  function mapView(book: string) {
    const { map, warnings } = loadMap(places.studyHome, book);
    const cards = loadCards(storeFile(places.studyHome)).filter((c) => c.book === book);
    const due = new Set(dueCards(cards, today()).map((c) => c.id));
    const running = jobs.running();
    const concepts: Record<string, { lesson: string | null; reached?: Reached; cards: number; due: number; generating: boolean; record: boolean }> = {};
    for (const { concept } of conceptsOf(map)) {
      const path = `books/${book}/${concept.slug}`;
      const lesson = hasLesson(book, concept.slug) ? readLesson(places, path) : null;
      const saved = lesson && saving ? readProgress(places, path) : null;
      const mine = cards.filter((c) => c.concept === concept.slug);
      concepts[concept.slug] = {
        lesson: lesson ? path : null,
        ...(lesson && saved ? { reached: { at: lesson.steps.findIndex((s) => s.id === saved.step) + 1, of: lesson.steps.length, finished: saved.finish !== undefined } } : {}),
        cards: mine.length, due: mine.filter((c) => due.has(c.id)).length,
        generating: running?.book === book && running.concept === concept.slug,
        record: existsSync(recordPath(places, book, concept.slug)),
      };
    }
    return { map, order: orderOf(map), concepts, warnings: warnings.map((w) => `${w.path}: ${w.message}`) };
  }

  /** What was written down of the sessions on a concept, with what the screen needs around it. Null when there is no record. */
  function recordView(book: string, slug: string): ConceptRecord | null {
    const { map } = loadMap(places.studyHome, book);
    const chapter = map.parts.flatMap((p) => p.chapters).find((c) => c.concepts.some((x) => x.slug === slug));
    const concept = chapter?.concepts.find((x) => x.slug === slug);
    const record = concept && readRecord(places, book, slug);
    if (!chapter || !concept || !record) return null;
    const path = `books/${book}/${slug}`;
    const lesson = hasLesson(book, slug);
    return {
      ...record, book: map.book.title, chapter: `${chapter.number}. ${chapter.title}`, title: concept.title,
      done: concept.status?.state === "done" ? concept.status.date : null,
      lesson: lesson ? path : null, opened: lesson && saving && readProgress(places, path) !== null,
    };
  }

  /** Answers the request if it is one of these. Resolves to false when it is not. */
  return async function handle(path: string, req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const query = new URL(req.url ?? "", "http://localhost").searchParams;
    const get = req.method === "GET";

    if (path === "/api/home" && get) { send(res, 200, { ...homeOf(places, saving), jobs: jobs.list().slice(0, 5) }); return true; }
    if (path === "/api/review" && get) { send(res, 200, dueToday(places, hasLesson)); return true; }
    if (path === "/api/jobs" && get) { send(res, 200, jobs.list()); return true; }
    if (path === "/api/prepare" && get) { send(res, 200, (prepare?.state() ?? { ahead: 0, waiting: [], pausedUntil: null }) satisfies Prepare); return true; }
    if (path === "/api/profile" && get) { send(res, 200, { text: readProfile(places) }); return true; }
    if (path === "/api/settings" && get) { send(res, 200, readSettings(places)); return true; }
    if (path === "/api/map" && get) {
      const book = query.get("book") ?? "";
      if (!/^[a-z][a-z0-9-]*$/.test(book)) { fail(res, "not-found", "no such book"); return true; }
      try { send(res, 200, mapView(book)); }
      catch (e) { if (!(e instanceof MapError)) throw e; fail(res, "not-found", e.message); }
      return true;
    }

    if (path === "/api/record" && get) {
      const book = query.get("book") ?? "", concept = query.get("concept") ?? "";
      const slug = /^[a-z][a-z0-9-]*$/;
      try {
        const found = slug.test(book) && slug.test(concept) ? recordView(book, concept) : null;
        if (found) send(res, 200, found); else fail(res, "not-found", "no record of this concept");
      } catch (e) { if (!(e instanceof MapError)) throw e; fail(res, "not-found", e.message); }
      return true;
    }

    // A file to study from comes as the body itself, not as JSON. Only this app's own page can send one: a page
    // elsewhere would have to ask first to send a PDF, and is turned away before it gets here.
    if (path === "/api/sources") {
      if (req.method !== "POST" || !/^application\/pdf\b/.test(req.headers["content-type"] ?? "")) { fail(res, "bad-request", "send a PDF with POST"); return true; }
      if (!saving) { fail(res, "off", "nothing is saved in this run"); return true; }
      const id = query.get("id") ?? undefined, name = query.get("name") ?? "";
      if (!name.trim() || name.length > 300) { fail(res, "bad-request", "name the file"); return true; }
      try { send(res, 200, await receive(places, req, name, id)); }
      catch (e) { if (res.destroyed) return true; if (e instanceof SourceError) fail(res, "bad-request", e.message, e.reason); else fail(res, "failed", (e as Error).message); }
      return true;
    }

    switch (path) {
      case "/api/review/question":
        await act(req, res, "none", cardRequest, async ({ id }, signal) => (await review.question(id, await tutor(), signal)) ?? Promise.reject(refuse("not-found", "no such card")));
        return true;
      case "/api/review/answer":
        await act(req, res, "engine", cardAnswerRequest, async ({ id, answer, earlier }, signal) => (await review.answer(id, answer, earlier, saving, signal)) ?? Promise.reject(refuse("not-found", "no such card")));
        return true;
      case "/api/review/reveal":
        await act(req, res, "none", cardRequest, async ({ id }) => review.reveal(id) ?? Promise.reject(refuse("not-found", "no such card")));
        return true;
      case "/api/review/self":
        await act(req, res, "saving", cardSelfRequest, async ({ id, grade }) => review.self(id, grade) ?? Promise.reject(refuse("not-found", "no such card")));
        return true;

      case "/api/map/depth":
        await act(req, res, "saving", depthRequest, async ({ book, concept, depth }) => onMap(() => {
          const next = validateMap(setDepth(loadMap(places.studyHome, book).map, concept, depth), book).map;
          saveMap(places.studyHome, next);
          return mapView(book);
        }));
        return true;
      case "/api/map/move":
        await act(req, res, "saving", moveRequest, async ({ book, concept, by }) => onMap(() => {
          const next = validateMap(moveConcept(loadMap(places.studyHome, book).map, concept, by), book).map;
          saveMap(places.studyHome, next);
          return mapView(book);
        }));
        return true;

      case "/api/known/ask":
        await act(req, res, "engine", knownRequest, async ({ book, concept }, signal) => {
          const about = unstarted(book, concept);
          const questions = await knownQuestions({ ...about, learner: ctx.learner(), signal });
          for (const [key, kept] of checks) if (Date.now() - kept.at > CHECK_KEPT_MS) checks.delete(key);
          checks.set(`${book}/${concept}`, { at: Date.now(), about, questions });
          return { questions: questions.map((q) => q.question) };
        });
        return true;
      case "/api/known/answer":
        await act(req, res, "engine", knownAnswerRequest, async ({ book, concept, answers }, signal): Promise<KnownOutcome> => {
          const kept = checks.get(`${book}/${concept}`);
          if (!kept || Date.now() - kept.at > CHECK_KEPT_MS || answers.length !== kept.questions.length) throw refuse("not-found", "this check is no longer open");
          const results = await gradeKnown({ about: kept.about, items: kept.questions.map((q, i) => ({ ...q, answer: answers[i]! })), signal });
          checks.delete(`${book}/${concept}`);
          const right = results.filter((r) => r.verdict === "correct").length;
          if (saving) logEvent(places, { kind: "known-check", book, concept, right, total: results.length, on: today() });
          return { results, right, total: results.length };
        });
        return true;

      case "/api/generate":
        await act(req, res, "saving", generateRequest, async ({ book, concept, again }) => {
          if (!(await tutor())) throw refuse("off", "writing a lesson needs Claude Code");
          const found = onMap(() => conceptsOf(loadMap(places.studyHome, book).map).find((c) => c.concept.slug === concept));
          if (!found || !STUDIED.includes(found.concept.depth)) throw refuse("not-found", "no such concept to study in this book");
          if (hasLesson(book, concept) && !again) throw refuse("bad-request", "this concept already has a lesson");
          if (jobs.running()) throw refuse("busy", "another lesson is being written");
          prepare?.resume();
          return jobs.start(book, concept, found.concept.title, again);
        });
        return true;
      case "/api/jobs/cancel":
        await act(req, res, "none", jobRequest, async ({ id }) => ({ ok: jobs.cancel(id) }));
        return true;

      case "/api/profile":
        await act(req, res, "saving", profileRequest, async ({ text }) => { writeProfile(places, text); return { ok: true }; });
        return true;
      case "/api/settings":
        await act(req, res, "saving", settingsShape, async (settings) => { writeSettings(places, settings); prepare?.resume(); void prepare?.tick(); return settings; });
        return true;
      case "/api/flag":
        await act(req, res, "saving", flagRequest, async ({ lesson, step, note }) => {
          const found = readLesson(places, lesson)?.steps.find((s) => s.id === step);
          if (!found) throw refuse("not-found", "no such screen");
          mkdirSync(join(places.studyHome, "feedback"), { recursive: true });
          appendFileSync(join(places.studyHome, "feedback", "flags.jsonl"), JSON.stringify({ at: new Date().toISOString(), lesson, step, stage: found.stage, title: found.title, note }) + "\n");
          logEvent(places, { kind: "flag", lesson, step, note, on: today() });
          return { ok: true };
        });
        return true;
      case "/api/opened":
        await act(req, res, "saving", openedRequest, async ({ lesson }) => {
          // A window left open reloads on its own (a restart of the server, a new build): that is not a sitting.
          const before = opened.get(lesson);
          opened.set(lesson, Date.now());
          if (before === undefined || Date.now() - before > OPENED_APART_MS) logEvent(places, { kind: "lesson-opened", lesson, on: today() });
          return { ok: true };
        });
        return true;

      case "/api/books/outline":
        await act(req, res, "engine", outlineRequest, async ({ title, author }, signal) => {
          const outline = await outlineBook({ title, author, signal });
          let slug = slugFor(outline.title || title);
          for (let n = 2; bookExists(places, slug); n++) slug = `${slugFor(outline.title || title)}-${n}`;
          return { ...outline, slug };
        });
        return true;
      case "/api/books/draft":
        await act(req, res, "engine", draftRequest, async ({ title, author, edition, source, parts }, signal) => {
          const numbers = parts.flatMap((p) => p.chapters.map((c) => c.number));
          if (numbers.some((n, i) => i > 0 && n <= numbers[i - 1]!)) throw refuse("bad-request", "chapter numbers must ascend");
          let slug = slugFor(title);
          for (let n = 2; bookExists(places, slug); n++) slug = `${slugFor(title)}-${n}`;
          const draft = await draftMap({ title, author, edition, parts, learner: ctx.learner(), signal });
          const basis = source === "tutor" ? tr("원문 파일 없이 튜터의 지식으로 작성했다. 목차는 학습자가 가진 책과 대조했다.", "Written from the tutor's knowledge, without the book's text. The table of contents was checked against the learner's copy.") : tr("목차는 학습자가 입력했고, 개념과 깊이는 원문 파일 없이 튜터의 지식으로 작성했다.", "The learner entered the table of contents; the concepts and depths were written from the tutor's knowledge, without the book's text.");
          return { slug, map: onMap(() => assembleMap({ slug, title, author, edition, basis, parts, draft })) satisfies BookMap };
        });
        return true;
      case "/api/books/draft-from-files":
        await act(req, res, "engine", sourceDraftRequest, async ({ source, title }, signal) => {
          const files = onFiles(() => waiting(places, source));
          const batches = onFiles(() => forDraft(files));
          const names = files.map((f) => f.file), digest = batches.some((b) => b.digest);
          const drafts: SourceDraft[] = [];
          // Three at a time. When one fails the rest are stopped: a map missing some of the files is not a map of them.
          const stop = new AbortController(), either = AbortSignal.any([signal, stop.signal]);
          const starts = batches.map((_, i) => batches.slice(0, i).reduce((n, b) => n + b.files.length, 0));
          let at = 0;
          const work = async () => {
            while (at < batches.length) {
              const i = at++, { files: some, text } = batches[i]!;
              const part = batches.length > 1 ? { from: starts[i]! + 1, to: starts[i]! + some.length, names } : undefined;
              drafts[i] = await draftFromFiles({ title, material: text, digest: batches[i]!.digest, part, learner: ctx.learner(), signal: either });
            }
          };
          try { await Promise.all([work(), work(), work()]); } catch (e) { stop.abort(); throw e; }
          const draft = mergeDrafts(drafts);
          const named = title || draft.title;
          // A title with no Latin letters gives no folder name; the first file's name does.
          let base = slugFor(named);
          if (base.startsWith("book")) base = slugFor(files[0]!.file.replace(/\.pdf$/, ""));
          let slug = base;
          for (let n = 2; bookExists(places, slug); n++) slug = `${base}-${n}`;
          return { slug, map: onMap(() => assembleFromFiles({ slug, title: named, files: files.map((f) => ({ file: f.file, pages: f.pages.length })), draft, digest, on: today() })) satisfies BookMap };
        });
        return true;
      case "/api/books":
        await act(req, res, "saving", bookRequest, async ({ slug, map, source }) => {
          const files = onMap(() => validateMap(map, slug)).map.book.sources?.map((f) => f.file);
          // A map made from files is kept only with its files: its lessons are written from them.
          if (files && !(source && holds(places, source, files))) throw refuse("bad-request", "the files this map was made from are no longer waiting", "gone");
          const made = onMap(() => createBook(places, map, slug));
          if (files && source) adopt(places, source, slug, files);
          return { slug: made.book.slug };
        });
        return true;
    }
    return false;
  };
}
