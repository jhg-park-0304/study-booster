/**
 * Review cards and their schedule.
 *
 * Dates and intervals are worked out here and nowhere else, by fixed rules, so the schedule is the same whoever
 * asks: the app when a lesson is finished, the tutor skills through scripts/cards.ts. A card sits in a box; the box
 * says how many days until it is asked again. A good answer moves it one box up, a hard one repeats the box, and a
 * failed one sends it back to the first box.
 *
 * Cards live in the study folder, review/cards.json. `STUDY_CARDS` names another file.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";

/** Days until the next review, by box. A new card starts in box 0. */
export const INTERVALS = [1, 3, 7, 14, 30, 60, 120];
export const GRADES = ["again", "hard", "good"] as const;
export const TYPES = ["recall", "apply"] as const;
export type Grade = (typeof GRADES)[number];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cardShape = z.object({
  id: z.string().min(1),
  book: z.string().min(1),
  concept: z.string().min(1),
  type: z.enum(TYPES),
  q: z.string().min(1),
  a: z.string().min(1),
  box: z.number().int().min(0).max(INTERVALS.length - 1),
  due: day,
  created: day,
  lapses: z.number().int().min(0),
  history: z.array(z.object({ date: day, grade: z.enum(GRADES) })),
});
export type Card = z.infer<typeof cardShape>;
export type NewCard = Pick<Card, "book" | "concept" | "type" | "q" | "a">;

/** A calendar day where the learner is, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}
export const isDay = (value: string) => day.safeParse(value).success && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && addDays(value, 0) === value;
/** Calendar arithmetic, done in UTC so a clock change never shifts the day. */
export function addDays(from: string, days: number): string {
  const d = new Date(`${from}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const storeFile = (studyHome: string) => process.env.STUDY_CARDS ?? join(studyHome, "review", "cards.json");

export function loadCards(file: string): Card[] {
  if (!existsSync(file)) return [];
  return z.array(cardShape).parse(JSON.parse(readFileSync(file, "utf8")));
}
/** Written to a second file and moved into place, so a crash never leaves half a file. */
export function saveCards(file: string, cards: Card[]): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(cards, null, 2) + "\n");
  renameSync(`${file}.tmp`, file);
}

/** Adds new cards to `cards`, due the day after `on`. Returns the ids given, in order. */
export function addCards(cards: Card[], incoming: NewCard[], on: string): { added: string[]; firstDue: string } {
  const taken = new Set(cards.map((c) => c.id));
  const firstDue = addDays(on, INTERVALS[0]!);
  const added = incoming.map((item) => {
    const prefix = `${item.book}-${item.concept}`;
    let number = 1;
    while (taken.has(`${prefix}-${number}`)) number++;
    const id = `${prefix}-${number}`;
    taken.add(id);
    cards.push({ id, book: item.book, concept: item.concept, type: item.type, q: item.q, a: item.a, box: 0, due: firstDue, created: on, lapses: 0, history: [] });
    return id;
  });
  return { added, firstDue };
}

/** Records one review of a card and sets when it comes back. */
export function gradeCard(card: Card, grade: Grade, on: string): void {
  if (grade === "again") { card.box = 0; card.lapses += 1; }
  else if (grade === "good") card.box = Math.min(card.box + 1, INTERVALS.length - 1);
  // "hard" keeps the box, so the same interval repeats.
  card.due = addDays(on, INTERVALS[card.box]!);
  card.history.push({ date: on, grade });
}

/** Cards to review on a day: due then or earlier, the longest overdue first. */
export function dueCards(cards: Card[], on: string, book?: string): Card[] {
  return cards.filter((c) => c.due <= on && (!book || c.book === book)).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function stats(cards: Card[], on: string) {
  const boxes = INTERVALS.map((_, i) => cards.filter((c) => c.box === i).length);
  const upcoming: Record<string, number> = {};
  for (let offset = 0; offset < 8; offset++) {
    const d = addDays(on, offset);
    upcoming[d] = cards.filter((c) => (offset === 0 ? c.due <= d : c.due === d)).length;
  }
  return {
    total: cards.length,
    due_now: upcoming[on]!,
    by_box: Object.fromEntries(boxes.map((n, i) => [`box${i} (${INTERVALS[i]}d)`, n])),
    next_7_days: upcoming,
    struggling: cards.filter((c) => c.lapses >= 2).map((c) => ({ id: c.id, lapses: c.lapses })).sort((a, b) => b.lapses - a.lapses),
  };
}
