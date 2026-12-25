/**
 * What the home screen shows, in the order the learner should meet it: the cards due today, the lessons under
 * way, and the next concept of each book.
 */
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { orderOf } from "../map/edit.ts";
import { conceptsOf, STUDIED, type Depth } from "../map/schema.ts";
import { loadMap, MapError } from "../map/store.ts";
import { addDays, dueCards, loadCards, storeFile, today } from "../review/cards.ts";
import { lessonIndex, readLesson, type Places } from "./lessons.ts";
import { readEvents } from "./log.ts";
import { readProgress } from "./progress.ts";

export type Under = { path: string; book: string; bookTitle: string; concept: string; title: string; chapter: number | null; at: number; of: number; stage: number; updatedAt: string | null };
export type Upcoming = { book: string; bookTitle: string; concept: string; title: string; chapter: number; depth: Depth; why: string; lesson: string | null };
export type BookSummary = { slug: string; title: string; author: string; studied: number; done: number; doing: number };
export type Home = {
  on: string;
  profile: boolean;
  due: { count: number; concepts: number; next: { date: string; count: number } | null; total: number };
  under: Under[];
  next: Upcoming[];
  books: BookSummary[];
  /** The last seven days, today included. */
  week: { lessons: number; reviews: number; onTime: number; reviewedDue: number };
};

export const bookSlugs = (places: Places): string[] => {
  const root = join(places.studyHome, "books");
  return existsSync(root) ? readdirSync(root).filter((n) => /^[a-z][a-z0-9-]*$/.test(n) && statSync(join(root, n)).isDirectory() && existsSync(join(root, n, "map.json"))).sort() : [];
};

export function homeOf(places: Places, saving: boolean): Home {
  const on = today();
  const cards = loadCards(storeFile(places.studyHome));
  const due = dueCards(cards, on);
  const later = cards.filter((c) => c.due > on).map((c) => c.due).sort();
  const lessons = new Set(lessonIndex(places).map((e) => e.path));
  const under: Under[] = [];
  const next: Upcoming[] = [];
  const books: BookSummary[] = [];

  for (const book of bookSlugs(places)) {
    let map;
    try { ({ map } = loadMap(places.studyHome, book)); } catch (e) { if (e instanceof MapError) continue; throw e; }
    const all = conceptsOf(map);
    const studied = all.filter(({ concept }) => STUDIED.includes(concept.depth));
    books.push({
      slug: book, title: map.book.title, author: map.book.author, studied: studied.length,
      done: studied.filter(({ concept }) => concept.status?.state === "done").length, doing: studied.filter(({ concept }) => concept.status?.state === "doing").length,
    });
    const bySlug = new Map(all.map((c) => [c.concept.slug, c]));
    const started = new Set<string>();
    for (const { concept, chapter } of studied) {
      const path = `books/${book}/${concept.slug}`;
      if (!lessons.has(path) || concept.status?.state === "done") continue;
      const saved = saving ? readProgress(places, path) : null;
      if (saved?.finish) continue;
      // Under way: something is saved for it, or the map says it was studied part-way with the tutor skills.
      if (!saved && concept.status?.state !== "doing") continue;
      const lesson = readLesson(places, path);
      if (!lesson) continue;
      const stageInMap = concept.status?.state === "doing" ? concept.status.stage : 0;
      const at = saved ? lesson.steps.findIndex((s) => s.id === saved.step) : Math.max(0, lesson.steps.findIndex((s) => s.stage >= stageInMap));
      under.push({ path, book, bookTitle: map.book.title, concept: concept.slug, title: lesson.meta.title, chapter, at: at + 1, of: lesson.steps.length, stage: lesson.steps[Math.max(0, at)]!.stage, updatedAt: saved?.updatedAt ?? null });
      started.add(concept.slug);
    }
    // The next concept by the plan: the first not started. One that is under way but has no lesson yet counts as next.
    const upcoming = orderOf(map).map(({ slug }) => bySlug.get(slug)!).find(({ concept }) => !started.has(concept.slug) && concept.status?.state !== "done");
    if (upcoming) {
      const path = `books/${book}/${upcoming.concept.slug}`;
      next.push({ book, bookTitle: map.book.title, concept: upcoming.concept.slug, title: upcoming.concept.title, chapter: upcoming.chapter, depth: upcoming.concept.depth, why: upcoming.concept.why, lesson: lessons.has(path) ? path : null });
    }
  }
  under.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));

  const from = addDays(on, -6);
  const events = readEvents(places).filter((e) => e.on >= from);
  const reviews = events.filter((e) => e.kind === "review");
  return {
    on,
    profile: existsSync(join(places.studyHome, "learner", "profile.md")),
    due: { count: due.length, concepts: new Set(due.map((c) => `${c.book}/${c.concept}`)).size, next: later.length ? { date: later[0]!, count: later.filter((d) => d === later[0]).length } : null, total: cards.length },
    under, next, books,
    week: {
      lessons: events.filter((e) => e.kind === "lesson-finished").length,
      reviews: reviews.length,
      // A card reviewed on its day or the day after was reviewed on time.
      onTime: reviews.filter((e) => e.kind === "review" && e.on <= addDays(e.due, 1)).length,
      reviewedDue: reviews.length,
    },
  };
}
