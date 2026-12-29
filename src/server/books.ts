/**
 * Adding a book: a draft from the tutor (src/engine/outline.ts) becomes a map (src/map/schema.ts), and a map the
 * learner accepts becomes the book's folder in the study folder.
 */
import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import type { MapDraft, SourceDraft, Toc } from "../engine/outline.ts";
import { STUDIED, type BookMap, type Depth, type Pages } from "../map/schema.ts";
import { MapError, saveMap, validateMap } from "../map/store.ts";
import type { Places } from "./lessons.ts";
import { tr } from "../lang.ts";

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
export function assembleMap(input: { slug: string; title: string; author: string; edition: string; basis: string; parts: Toc; draft: MapDraft; sources?: { file: string; pages: number }[]; where?: Map<string, Pages> }): BookMap {
  const byChapter = new Map(input.draft.chapters.map((c) => [c.number, c.concepts]));
  const taken = new Set<string>();
  const depths = new Map<string, Depth>();
  const parts = input.parts.map((part) => ({
    ...(part.title ? { title: oneLine(part.title) } : {}),
    chapters: part.chapters.map((chapter) => ({
      number: chapter.number,
      title: oneLine(chapter.title),
      // A chapter the draft left out is kept, as one part to read in the book.
      concepts: (byChapter.get(chapter.number) ?? [{ slug: `chapter-${chapter.number}`, title: oneLine(chapter.title), depth: "read" as const, why: tr("초안이 이 챕터의 개념을 나누지 못했다. 책으로 읽거나 지도에서 직접 정한다.", "The draft could not split this chapter into concepts. Read it in the book, or set it yourself in the map.") }]).map((c) => {
        let slug = c.slug;
        for (let n = 2; taken.has(slug); n++) slug = `${c.slug}-${n}`;
        taken.add(slug);
        depths.set(slug, c.depth);
        const source = input.where?.get(c.slug);
        return { slug, title: oneLine(c.title), depth: c.depth, why: oneLine(c.why), ...(STUDIED.includes(c.depth) ? { status: { state: "todo" as const } } : {}), ...(source ? { source } : {}) };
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
    book: { slug: input.slug, title: oneLine(input.title), author: oneLine(input.author) || tr("(저자 미상)", "(author unknown)"), edition: oneLine(input.edition) || tr("(판본 미확인)", "(edition not checked)"), basis: oneLine(input.basis), ...(input.sources ? { sources: input.sources } : {}) },
    notes: [tr("깊이와 순서는 튜터의 초안이다. 지도 화면에서 고친다.", "Depths and order are the tutor's draft. Change them on the map screen."), ...input.draft.notes.map(oneLine)],
    plan: { ...(input.draft.planNote.trim() ? { note: oneLine(input.draft.planNote) } : {}), sessions },
    parts,
  };
  return validateMap(map, input.slug).map;
}

/**
 * Several drafts, each of some of the files, as one. Drafts do not see each other, so two can give the same name to
 * different concepts; the later one is renamed here, while it is still known which pages it was given.
 */
export function mergeDrafts(drafts: SourceDraft[]): SourceDraft {
  const taken = new Set<string>();
  const all = drafts.map((draft) => {
    const renamed = new Map<string, string>();
    const chapters = draft.chapters.map((chapter) => ({ ...chapter, concepts: chapter.concepts.map((c) => {
      let slug = c.slug;
      for (let n = 2; taken.has(slug); n++) slug = `${c.slug}-${n}`;
      taken.add(slug);
      if (!renamed.has(c.slug)) renamed.set(c.slug, slug);
      return { ...c, slug };
    }) }));
    return { ...draft, chapters, sessions: draft.sessions.map((s) => s.map((slug) => renamed.get(slug) ?? slug)) };
  });
  if (all.length === 1) return all[0]!;
  return {
    title: all[0]!.title,
    author: all.find((d) => d.author)?.author ?? "",
    chapters: all.flatMap((d) => d.chapters),
    sessions: all.flatMap((d) => d.sessions),
    planNote: tr("자료를 올린 순서를 따랐다. 자료가 많아 몇 묶음으로 나눠 정했으므로, 묶음 사이의 순서는 직접 확인한다.", "Follows the order the files were put in. There were many, so they were planned in several groups; check the order between groups yourself."),
    notes: [...new Set(all.flatMap((d) => d.notes))].slice(0, 10),
  };
}

/**
 * A map from a draft made from files. A draft names files and pages loosely (a name without its ending, a range a
 * page too long), so each is held to a file that is there and to pages it has; a chapter in a file that is not
 * there is a draft that cannot be used.
 */
export function assembleFromFiles(input: { slug: string; title: string; files: { file: string; pages: number }[]; draft: SourceDraft; digest: boolean; on: string }): BookMap {
  const loose = (name: string) => name.normalize("NFC").toLowerCase().replace(/\.pdf$/, "").trim();
  const where = new Map<string, Pages>();
  let last = 0;
  const chapters = input.draft.chapters.map((chapter) => {
    const file = input.files.find((f) => f.file === chapter.file) ?? input.files.find((f) => loose(f.file) === loose(chapter.file)) ?? (input.files.length === 1 ? input.files[0] : undefined);
    if (!file) throw new MapError(`the draft puts a chapter in "${chapter.file}", which is not one of the files`);
    const number = Math.max(chapter.number, last + 1);
    last = number;
    for (const c of chapter.concepts) {
      const from = Math.min(Math.max(1, Math.min(c.from, c.to)), file.pages), to = Math.min(Math.max(c.from, c.to), file.pages);
      // The first of two concepts with one slug keeps its pages; the second is renamed by assembleMap and has none.
      if (!where.has(c.slug)) where.set(c.slug, { file: file.file, from, to });
    }
    return { number, title: chapter.title, concepts: chapter.concepts.map(({ from: _from, to: _to, ...c }) => c) };
  });
  const total = input.files.reduce((n, f) => n + f.pages, 0);
  const files = tr(`PDF 자료 ${input.files.length}개`, `${input.files.length} PDF file${input.files.length === 1 ? "" : "s"}`);
  return assembleMap({
    // Files that do not say who wrote them are named for what they are, where a book has its author.
    slug: input.slug, title: input.title, author: input.draft.author || files,
    edition: tr(`${files}, ${total}쪽 (${input.on}에 올림)`, `${files}, ${total} page${total === 1 ? "" : "s"} (uploaded ${input.on})`),
    basis: tr(`학습자가 올린 PDF 자료의 글에서 작성했다${input.digest ? "(긴 자료는 쪽마다 첫 부분만 보고 나눴다)" : ""}. 수업은 개념마다 적힌 쪽을 튜터가 읽고 쓴다.`, `Written from the text of the PDF material the learner uploaded${input.digest ? " (long material was split by the first part of each page)" : ""}. For each lesson the tutor reads the pages named for the concept.`),
    parts: [{ title: null, chapters: chapters.map(({ number, title }) => ({ number, title })) }],
    draft: { chapters: chapters.map(({ number, concepts }) => ({ number, concepts })), sessions: input.draft.sessions, planNote: input.draft.planNote, notes: input.draft.notes },
    sources: input.files, where,
  });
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
