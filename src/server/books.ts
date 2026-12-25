/**
 * Adding a book: a draft from the tutor (src/engine/outline.ts) becomes a map (src/map/schema.ts), and a map the
 * learner accepts becomes the book's folder in the study folder.
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { MapDraft, Toc } from "../engine/outline.ts";
import { STUDIED, type BookMap, type Depth } from "../map/schema.ts";
import { MapError, saveMap, validateMap } from "../map/store.ts";
import type { Places } from "./lessons.ts";

/** A folder name from a title: its letters and digits, hyphenated. A title with none of them gets "book". */
export function slugFor(title: string): string {
  // The main title, without a subtitle after a colon or a dash.
  const main = title.split(/\s*[:\u2013\u2014]\s+|\s+-\s+/)[0] || title;
  const words = main.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
  // Long titles are shortened to their initials, as "ddia" is.
  const slug = words.length > 3 ? words.map((w) => w[0]).join("") : words.join("-");
  return /^[a-z]/.test(slug) ? slug.slice(0, 40) : `book${slug ? `-${slug}` : ""}`.slice(0, 40);
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** Puts a draft into the map's shape, mending what a draft commonly gets wrong, so that it passes the map's rules. */
export function assembleMap(input: { slug: string; title: string; author: string; edition: string; basis: string; parts: Toc; draft: MapDraft }): BookMap {
  const byChapter = new Map(input.draft.chapters.map((c) => [c.number, c.concepts]));
  const taken = new Set<string>();
  const depths = new Map<string, Depth>();
  const parts = input.parts.map((part) => ({
    ...(part.title ? { title: oneLine(part.title) } : {}),
    chapters: part.chapters.map((chapter) => ({
      number: chapter.number,
      title: oneLine(chapter.title),
      // A chapter the draft left out is kept, as one part to read in the book.
      concepts: (byChapter.get(chapter.number) ?? [{ slug: `chapter-${chapter.number}`, title: oneLine(chapter.title), depth: "read" as const, why: "초안이 이 챕터의 개념을 나누지 못했다. 책으로 읽거나 지도에서 직접 정한다." }]).map((c) => {
        let slug = c.slug;
        for (let n = 2; taken.has(slug); n++) slug = `${c.slug}-${n}`;
        taken.add(slug);
        depths.set(slug, c.depth);
        return { slug, title: oneLine(c.title), depth: c.depth, why: oneLine(c.why), ...(STUDIED.includes(c.depth) ? { status: { state: "todo" as const } } : {}) };
      }),
    })),
  }));
  // The plan: what the draft ordered, without what is not studied or named twice, then whatever it forgot.
  const planned = new Set<string>();
  const sessions = input.draft.sessions
    .map((s) => s.filter((id) => STUDIED.includes(depths.get(id)!) && !planned.has(id) && planned.add(id)))
    .filter((s) => s.length > 0)
    .map((concepts) => ({ concepts }));
  for (const [slug, depth] of depths) if (STUDIED.includes(depth) && !planned.has(slug)) sessions.push({ concepts: [slug] });
  if (!sessions.length) throw new MapError("the draft has nothing to study");
  const map: BookMap = {
    version: 0,
    book: { slug: input.slug, title: oneLine(input.title), author: oneLine(input.author) || "(저자 미상)", edition: oneLine(input.edition) || "(판본 미확인)", basis: oneLine(input.basis) },
    notes: ["깊이와 순서는 튜터의 초안이다. 지도 화면에서 고친다.", ...input.draft.notes.map(oneLine)],
    plan: { ...(input.draft.planNote.trim() ? { note: oneLine(input.draft.planNote) } : {}), sessions },
    parts,
  };
  return validateMap(map, input.slug).map;
}

export const bookExists = (places: Places, slug: string) => existsSync(join(places.studyHome, "books", slug));

/** Writes a new book's map. A book that is already there is never written over. */
export function createBook(places: Places, data: unknown, slug: string): BookMap {
  if (bookExists(places, slug)) throw new MapError(`there is already a book in books/${slug}`);
  const { map } = validateMap(data, slug);
  mkdirSync(join(places.studyHome, "books", slug), { recursive: true });
  saveMap(places.studyHome, map);
  return map;
}
