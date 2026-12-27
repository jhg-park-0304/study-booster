/**
 * The day's review: which cards are due, the question each is asked with, and what an answer does to its schedule.
 *
 * The grade that moves a card is the one for the first answer. What follows (a second try, the explanation) is
 * teaching and changes nothing in the schedule: a card got right with help was not remembered.
 */
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { gradeCardAnswer, varyCard, type CardGrade } from "../engine/card.ts";
import type { Try } from "../engine/evaluate.ts";
import { conceptsOf } from "../map/schema.ts";
import { loadMap, MapError } from "../map/store.ts";
import { dueCards, gradeCard, loadCards, saveCards, storeFile, today, type Card, type Grade } from "../review/cards.ts";
import type { Places } from "./lessons.ts";
import { logEvent } from "./log.ts";
import { recordPath } from "./record.ts";
import { tr } from "../lang.ts";

/**
 * A card's question as the learner sees it. Cards written by the tutor skills open an `apply` question with a note
 * to the tutor ("[시험하는 것: ...] 예시 시나리오:", or in an English lesson "[Tests: ...] Example scenario:"); shown as it is, the note would give the answer's direction away.
 */
export const shownQuestion = (q: string) => q.replace(/^\s*\[(?:시험하는 것|Tests):[^\]]*\]\s*/, "").replace(/^(?:예시 시나리오|Example scenario):\s*/, "");

/** A card as the review screen gets it: without its answer. */
export type DueCard = { id: string; book: string; bookTitle: string; concept: string; conceptTitle: string; type: Card["type"]; q: string; box: number; lapses: number; due: string; lesson: string | null };
export type Graded = { grade: Grade; due: string; days: number; lapses: number };

/** Titles for the books and concepts that cards name, from the maps. */
function titles(places: Places, cards: Card[]) {
  const books = new Map<string, { title: string; concepts: Map<string, string> }>();
  for (const book of new Set(cards.map((c) => c.book))) {
    try {
      const { map } = loadMap(places.studyHome, book);
      books.set(book, { title: map.book.title, concepts: new Map(conceptsOf(map).map(({ concept }) => [concept.slug, concept.title])) });
    } catch (e) { if (!(e instanceof MapError)) throw e; }
  }
  return books;
}

/**
 * The cards due today, the longest overdue first, with concepts mixed: two cards of one concept do not follow
 * each other while another concept has a card left, so one answer is not the hint for the next.
 */
export function dueToday(places: Places, hasLesson: (book: string, concept: string) => boolean): { on: string; cards: DueCard[]; next: { date: string; count: number } | null; total: number } {
  const all = loadCards(storeFile(places.studyHome));
  const on = today();
  const due = dueCards(all, on);
  const queues = new Map<string, Card[]>();
  for (const card of due) queues.set(`${card.book}/${card.concept}`, [...(queues.get(`${card.book}/${card.concept}`) ?? []), card]);
  const mixed: Card[] = [];
  let last = "";
  while (queues.size) {
    // The most overdue head among the other concepts; the same concept again only when nothing else is left.
    const heads = [...queues.entries()].filter(([key]) => key !== last || queues.size === 1).sort((a, b) => (a[1][0]!.due < b[1][0]!.due ? -1 : a[1][0]!.due > b[1][0]!.due ? 1 : 0));
    const [key, queue] = heads[0]!;
    mixed.push(queue.shift()!);
    if (!queue.length) queues.delete(key);
    last = key;
  }
  const names = titles(places, due);
  const later = all.filter((c) => c.due > on).map((c) => c.due).sort();
  return {
    on,
    cards: mixed.map((c) => ({
      id: c.id, book: c.book, bookTitle: names.get(c.book)?.title ?? c.book, concept: c.concept, conceptTitle: names.get(c.book)?.concepts.get(c.concept) ?? c.concept,
      type: c.type, q: shownQuestion(c.q), box: c.box, lapses: c.lapses, due: c.due, lesson: hasLesson(c.book, c.concept) ? `books/${c.book}/${c.concept}` : null,
    })),
    next: later.length ? { date: later[0]!, count: later.filter((d) => d === later[0]).length } : null,
    total: all.length,
  };
}

/** New scenarios for `apply` cards, kept for the day so the question shown is the one graded. */
const variants = new Map<string, { on: string; question: string; answer: string }>();

export function createReview(places: Places) {
  const store = storeFile(places.studyHome);
  const find = (id: string) => {
    const cards = loadCards(store);
    const card = cards.find((c) => c.id === id);
    return card ? { cards, card } : null;
  };
  const shown = (card: Card) => { const v = variants.get(card.id); return v && v.on === today() ? v : { question: shownQuestion(card.q), answer: card.a }; };

  /** Moves a card by a grade, once a day: a second call on the same day changes nothing and says what was done. */
  function settle(id: string, grade: Grade, by: "tutor" | "self"): Graded | null {
    const found = find(id);
    if (!found) return null;
    const { cards, card } = found;
    const on = today();
    const days = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
    if (card.history.at(-1)?.date === on || card.due > on) return { grade: card.history.at(-1)?.grade ?? grade, due: card.due, days: days(on, card.due), lapses: card.lapses };
    const before = { box: card.box, due: card.due };
    gradeCard(card, grade, on);
    saveCards(store, cards);
    logEvent(places, { kind: "review", card: id, book: card.book, concept: card.concept, grade, by, due: before.due, on, boxBefore: before.box, boxAfter: card.box });
    return { grade, due: card.due, days: days(on, card.due), lapses: card.lapses };
  }

  /** A card missed in review goes into the concept's study record, where the next lesson or explanation can see it. */
  function noteMiss(card: Card, gap: string): void {
    const file = recordPath(places, card.book, card.concept);
    if (!existsSync(file)) return;
    const heading = tr("## 복습에서 틀린 것", "## Missed in review");
    const line = `- (${today()}) ${card.q.replace(/\s+/g, " ").slice(0, 120)}${gap ? `: ${gap}` : ""}`;
    appendFileSync(file, `${readFileSync(file, "utf8").includes(heading) ? "" : `\n${heading}\n\n`}${line}\n`);
  }

  return {
    /** The question to show for a card. An `apply` card gets a new scenario when the tutor is there. */
    async question(id: string, tutor: boolean, signal?: AbortSignal): Promise<{ q: string; varied: boolean } | null> {
      const found = find(id);
      if (!found) return null;
      const { card } = found;
      const kept = variants.get(id);
      if (kept?.on === today()) return { q: kept.question, varied: true };
      if (card.type !== "apply" || !tutor) return { q: shownQuestion(card.q), varied: false };
      try {
        const fresh = await varyCard(card, { signal });
        // A note for the tutor at the head of the question must not reach the learner, whatever came back.
        const question = shownQuestion(fresh.question);
        variants.set(id, { on: today(), question, answer: fresh.answer });
        return { q: question, varied: true };
      } catch (e) {
        if (signal?.aborted) throw e;
        // The card as written is still a card.
        console.error(`variant for ${id}: ${(e as Error).message}`);
        return { q: shownQuestion(card.q), varied: false };
      }
    },

    /** Grades an answer with the tutor. The first answer of the day moves the card. */
    async answer(id: string, answer: string, earlier: Try[], saving: boolean, signal?: AbortSignal): Promise<(Omit<CardGrade, "points"> & { points: CardGrade["points"]; graded: Graded | null; modelAnswer: string | null; ms: number }) | null> {
      const found = find(id);
      if (!found) return null;
      const { card } = found;
      const { question, answer: modelAnswer } = shown(card);
      const file = recordPath(places, card.book, card.concept);
      const { timing, ...grade } = await gradeCardAnswer({ question, modelAnswer, answer, earlier, record: existsSync(file) ? readFileSync(file, "utf8").slice(0, 5000) : undefined, signal });
      let graded: Graded | null = null;
      if (earlier.length === 0 && saving) {
        const mark: Grade = grade.verdict === "correct" ? "good" : grade.verdict === "partial" ? "hard" : "again";
        graded = settle(id, mark, "tutor");
        if (mark === "again") noteMiss(card, grade.gap);
      }
      return { ...grade, graded, modelAnswer: grade.move === "advance" ? modelAnswer : null, ms: timing.ms };
    },

    /** The model answer, for a learner who checks their own answer or does not know. */
    reveal(id: string): { a: string } | null {
      const found = find(id);
      return found ? { a: shown(found.card).answer } : null;
    },

    /** A grade the learner gives themselves. */
    self(id: string, grade: Grade): Graded | null {
      const found = find(id);
      if (!found) return null;
      const graded = settle(id, grade, "self");
      if (grade === "again") noteMiss(found.card, "");
      return graded;
    },
  };
}
