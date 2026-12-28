/**
 * Lessons written ahead of the learner, so the next one is there when they get to it.
 *
 * For each book, the next few concepts in study order that are not finished should have a lesson; how many is the
 * learner's setting. Every half minute, if nothing is being written, the first one missing is started. The book
 * touched most recently goes first. One lesson is written at a time, as with a lesson asked for by hand.
 *
 * A concept finished without a lesson (in conversation with the tutor skills, before the app had it) gets one too,
 * so that it can be gone through again. Those come right after the lesson each book needs next, before the rest.
 *
 * A lesson uses a good deal of the learner's Claude allowance, and a whole book can use up what a subscription gives
 * in a few hours, so a failure is not tried again straight away: the
 * concept is left for the learner's own button, and after two failures in a row writing ahead stops for a few
 * hours. That is what a used-up allowance looks like from here.
 */
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { STUDIED, conceptsOf } from "../map/schema.ts";
import { orderOf } from "../map/edit.ts";
import { loadMap, MapError } from "../map/store.ts";
import { bookSlugs } from "./home.ts";
import type { createJobs } from "./jobs.ts";
import { lessonIndex, type Places } from "./lessons.ts";
import { aheadOf, readSettings } from "./profile.ts";

export type Waiting = { book: string; concept: string; title: string };
export type Prepare = {
  /** How many concepts ahead the learner asked for. 0: lessons are made by hand only. */
  ahead: number;
  /** The lessons still to be written, in the order they will be. Empty while writing ahead is paused. */
  waiting: Waiting[];
  /** Set after failures: when writing ahead starts again. */
  pausedUntil: string | null;
};

const EVERY_MS = 30_000;
const AFTER_ONE_MISS_MS = 20 * 60_000;
const AFTER_MORE_MS = 3 * 60 * 60_000;
/** A concept whose lesson failed or was cancelled is left alone this long. */
const LEFT_ALONE_MS = 6 * 60 * 60_000;

export function createPrepare(places: Places, jobs: ReturnType<typeof createJobs>, able: () => Promise<boolean>) {
  const counted = new Set<string>();
  const leftAlone = new Map<string, number>();
  let misses = 0, pausedUntil = 0;

  // Two servers on one study folder (the installed one and a development one) must not both write the same lesson.
  const lock = join(places.studyHome, "log", "prepare.lock");
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const heldElsewhere = () => {
    try { const pid = Number(readFileSync(lock, "utf8")); return pid !== process.pid && alive(pid); } catch { return false; }
  };
  const release = () => { try { if (Number(readFileSync(lock, "utf8")) === process.pid) rmSync(lock); } catch { /* not ours, or gone */ } };
  process.on("exit", release);

  function plan(): Waiting[] {
    const ahead = aheadOf(readSettings(places));
    if (ahead === 0) return [];
    const have = new Set(lessonIndex(places).map((e) => e.path));
    const touched = (book: string) => { try { return statSync(join(places.studyHome, "books", book, "map.json")).mtimeMs; } catch { return 0; } };
    const soon: Waiting[] = [], back: Waiting[] = [], rest: Waiting[] = [];
    for (const book of bookSlugs(places).sort((a, b) => touched(b) - touched(a))) {
      let map;
      try { ({ map } = loadMap(places.studyHome, book)); } catch (e) { if (e instanceof MapError) continue; throw e; }
      const bySlug = new Map(conceptsOf(map).map((c) => [c.concept.slug, c.concept]));
      const studied = orderOf(map).flatMap(({ slug }) => { const c = bySlug.get(slug); return c && STUDIED.includes(c.depth) ? [c] : []; });
      const missing = (slug: string) => { const path = `books/${book}/${slug}`; return !have.has(path) && Date.now() - (leftAlone.get(path) ?? 0) >= LEFT_ALONE_MS; };
      studied.filter((c) => c.status?.state !== "done").slice(0, ahead).forEach((c, i) => {
        if (missing(c.slug)) (i === 0 ? soon : rest).push({ book, concept: c.slug, title: c.title });
      });
      for (const c of studied) if (c.status?.state === "done" && missing(c.slug)) back.push({ book, concept: c.slug, title: c.title });
    }
    return [...soon, ...back, ...rest];
  }

  /** Takes in how the lessons started from here ended. */
  function account(): void {
    for (const job of jobs.list()) {
      if (job.by !== "ahead" || job.state === "running" || counted.has(job.id)) continue;
      counted.add(job.id);
      release();
      if (job.state === "done") { misses = 0; continue; }
      leftAlone.set(`books/${job.book}/${job.concept}`, Date.now());
      // Cancelled is the learner's own doing, not a sign that something is wrong.
      if (job.state === "failed") { misses++; pausedUntil = Date.now() + (misses >= 2 ? AFTER_MORE_MS : AFTER_ONE_MISS_MS); }
    }
  }

  let busy = false;
  async function tick(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      account();
      if (jobs.running() || Date.now() < pausedUntil || heldElsewhere()) return;
      const first = plan()[0];
      if (!first || !(await able()) || jobs.running()) return;
      mkdirSync(join(places.studyHome, "log"), { recursive: true });
      writeFileSync(lock, String(process.pid));
      jobs.start(first.book, first.concept, first.title, false, "ahead");
    } catch (e) { console.error(e); } finally { busy = false; }
  }

  // The next one follows the last without waiting for the half minute.
  jobs.whenEnded(() => { setTimeout(() => void tick(), 2000).unref(); });
  const timer = setInterval(() => void tick(), EVERY_MS);
  timer.unref();
  setTimeout(() => void tick(), 5000).unref();

  return {
    tick,
    state(): Prepare {
      account();
      const paused = Date.now() < pausedUntil;
      return { ahead: aheadOf(readSettings(places)), waiting: paused || !existsSync(places.studyHome) ? [] : plan(), pausedUntil: paused ? new Date(pausedUntil).toISOString() : null };
    },
    /** The learner made a lesson by hand or changed the setting: what was held back is tried again. */
    resume(): void { misses = 0; pausedUntil = 0; leftAlone.clear(); },
  };
}
