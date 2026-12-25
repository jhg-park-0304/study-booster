/**
 * The review cards from the command line. The rules are in src/review/cards.ts; the tutor skills use this.
 *
 *   node scripts/cards.ts add                 read a JSON array of cards from stdin
 *   node scripts/cards.ts due [--book B]      cards due today or earlier, oldest first
 *   node scripts/cards.ts grade ID GRADE      GRADE is again | hard | good
 *   node scripts/cards.ts list [--concept C]  every card, optionally for one concept
 *   node scripts/cards.ts stats               counts per box and the next 7 days
 *
 * `--on YYYY-MM-DD` pretends today is that day. Card input for `add`: {"book", "concept", "type": "recall"|"apply", "q", "a"}
 * Cards live in $STUDY_HOME/review/cards.json, where STUDY_HOME defaults to ../personal. STUDY_CARDS names another file.
 */
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { addCards, dueCards, GRADES, gradeCard, isDay, loadCards, saveCards, stats, storeFile, today, TYPES, type Grade, type NewCard } from "../src/review/cards.ts";

const HOME = resolve(process.env.STUDY_HOME ?? join(import.meta.dirname, "..", "..", "personal"));
const STORE = storeFile(HOME);
const fail = (message: string): never => { console.error(`error: ${message}`); process.exit(1); };
const emit = (value: unknown) => console.log(JSON.stringify(value, null, 2));

const args = process.argv.slice(2);
const option = (name: string) => { const i = args.indexOf(`--${name}`); return i < 0 ? undefined : args.splice(i, 2)[1]; };
const onArg = option("on"), book = option("book"), concept = option("concept");
if (onArg !== undefined && !isDay(onArg)) fail(`'${onArg}' is not a YYYY-MM-DD date`);
const on = onArg ?? today();
const [command, ...rest] = args;

if (command === "add") {
  let incoming: unknown;
  try { incoming = JSON.parse(readFileSync(0, "utf8")); } catch (e) { fail(`stdin is not valid JSON: ${(e as Error).message}`); }
  if (!Array.isArray(incoming) || incoming.length === 0) fail("stdin must be a non-empty JSON array of cards");
  const items = incoming as Record<string, unknown>[];
  items.forEach((item, index) => {
    const missing = ["book", "concept", "type", "q", "a"].filter((key) => !String(item?.[key] ?? "").trim());
    if (missing.length) fail(`card ${index} is missing ${missing.join(", ")}`);
    if (!(TYPES as readonly unknown[]).includes(item.type)) fail(`card ${index} has type '${String(item.type)}'; use one of ${TYPES.join(", ")}`);
  });
  const cards = loadCards(STORE);
  const { added, firstDue } = addCards(cards, items as NewCard[], on);
  saveCards(STORE, cards);
  emit({ added, first_due: firstDue });
} else if (command === "due") {
  const cards = dueCards(loadCards(STORE), on, book);
  emit({ today: on, count: cards.length, cards });
} else if (command === "grade") {
  const [id, grade] = rest;
  if (!id || !(GRADES as readonly unknown[]).includes(grade)) fail(`usage: grade ID ${GRADES.join(" | ")}`);
  const cards = loadCards(STORE);
  const card = cards.find((c) => c.id === id) ?? fail(`no card with id '${id}'`);
  gradeCard(card, grade as Grade, on);
  saveCards(STORE, cards);
  emit({ id: card.id, grade, box: card.box, due: card.due, lapses: card.lapses });
} else if (command === "list") {
  const cards = loadCards(STORE).filter((c) => !concept || c.concept === concept);
  emit({ count: cards.length, cards });
} else if (command === "stats") {
  emit(stats(loadCards(STORE), on));
} else {
  console.error("usage: node scripts/cards.ts add | due [--book B] | grade ID again|hard|good | list [--concept C] | stats   [--on YYYY-MM-DD]");
  process.exit(2);
}
