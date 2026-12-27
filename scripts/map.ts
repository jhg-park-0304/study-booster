/**
 * Reads and changes a book's map. The map is data (map.json, src/map/schema.ts); map.md beside it is written from it.
 * Statuses are changed here, not by hand, so the two files and the rules between them cannot drift apart.
 *
 *   node scripts/map.ts check <book>                         validate map.json, and say if map.md is out of date
 *   node scripts/map.ts render <book>                        validate, then write map.md
 *   node scripts/map.ts next <book>                          the next concept to study, by the session plan
 *   node scripts/map.ts status <book> <slug> todo
 *   node scripts/map.ts status <book> <slug> doing <stage>   the stage reached, 0 to 8
 *   node scripts/map.ts status <book> <slug> done [date]     the date defaults to today
 *
 * Maps live in the personal folder: $STUDY_HOME/books/<book>/, where STUDY_HOME defaults to ../personal.
 * Exits 1 on an error. Warnings are printed and do not fail.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { langFrom } from "../src/lang.ts";
import { renderMap, statusLabel } from "../src/map/markdown.ts";
import { languageOf } from "../src/server/profile.ts";
import { conceptsOf, STUDIED, type BookMap, type Status } from "../src/map/schema.ts";
import { loadMap, mapFiles, MapError, setStatus } from "../src/map/store.ts";
import { today } from "../src/review/cards.ts";

const HOME = resolve(process.env.STUDY_HOME ?? join(import.meta.dirname, "..", "..", "personal"));
// map.md is written in the language the learner set in the app.
langFrom(languageOf({ appRoot: resolve(import.meta.dirname, ".."), studyHome: HOME }));
const [command, book, ...rest] = process.argv.slice(2);
const fail = (message: string): never => { console.error(message); process.exit(1); };
if (!command || !book || !["check", "render", "next", "status"].includes(command)) {
  console.error("usage: node scripts/map.ts check|render|next <book>\n       node scripts/map.ts status <book> <slug> todo | doing <stage> | done [YYYY-MM-DD]");
  process.exit(2);
}
const mdFile = mapFiles(HOME, book).md;

/** Runs a step; a map that is not sound has every problem printed and the command stops. */
function sound<T>(run: () => T): T {
  try { return run(); } catch (e) {
    if (!(e instanceof MapError)) throw e;
    if (!e.issues.length) console.error(e.message);
    for (const i of e.issues) console.error(`${i.level === "warning" ? "warn " : "error"}  ${i.path}: ${i.message}`);
    process.exit(1);
  }
}
function load(): BookMap {
  const { map, warnings } = sound(() => loadMap(HOME, book!));
  for (const i of warnings) console.error(`warn   ${i.path}: ${i.message}`);
  return map;
}

if (command === "check") {
  const map = load();
  const fresh = existsSync(mdFile) && readFileSync(mdFile, "utf8") === renderMap(map);
  const studied = conceptsOf(map).filter(({ concept }) => STUDIED.includes(concept.depth));
  console.log(`ok    ${book}: ${conceptsOf(map).length} concepts, ${studied.length} to study, ${studied.filter(({ concept }) => concept.status?.state === "done").length} done`);
  if (!fresh) fail(`map.md does not match map.json; run: node scripts/map.ts render ${book}`);
} else if (command === "render") {
  writeFileSync(mdFile, renderMap(load()));
  console.log(`wrote ${mdFile}`);
} else if (command === "next") {
  const map = load();
  const all = new Map(conceptsOf(map).map((c) => [c.concept.slug, c]));
  const order = map.plan.sessions.flatMap((s, i) => s.concepts.map((slug) => ({ slug, session: i + 1 })));
  // Something under way comes before anything not yet started.
  const pick = order.find(({ slug }) => all.get(slug)!.concept.status?.state === "doing") ?? order.find(({ slug }) => all.get(slug)!.concept.status?.state === "todo");
  if (!pick) console.log("nothing left in the plan");
  else {
    const { concept, chapter } = all.get(pick.slug)!;
    console.log(JSON.stringify({ slug: concept.slug, title: concept.title, depth: concept.depth, why: concept.why, status: statusLabel(concept.status), chapter, session: pick.session }, null, 2));
  }
} else {
  const [slug, state, value] = rest;
  const status: Status | null =
    state === "todo" ? { state: "todo" }
    : state === "doing" ? { state: "doing", stage: Number(value) }
    : state === "done" ? { state: "done", date: value ?? today() }
    : null;
  if (!slug || !status) fail("the state is todo, doing <stage> or done [YYYY-MM-DD]");
  sound(() => setStatus(HOME, book, slug!, status!));
  console.log(`${slug}: ${statusLabel(status!)}`);
}
