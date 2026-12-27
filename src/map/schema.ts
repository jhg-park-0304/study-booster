/**
 * Book map v0: what a book is split into, how deep each concept goes, the order of study, and how far along it is.
 * The prose version is docs/map-spec.md.
 *
 * map.json is the source. map.md beside it is written from it (markdown.ts) for a person to read, and is never edited.
 * Objects are strict, as in the lesson spec: a key this file does not name is an error.
 */
import { z } from "zod";

/** One line of text. It goes into a table cell, so it cannot hold a line break. */
const line = z.string().min(1).regex(/^[^\n\r]+$/, "one line, no line breaks");
const slug = z.string().regex(/^[a-z][a-z0-9-]*$/, "lowercase letters, digits and hyphens");
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "a date as YYYY-MM-DD")
  .refine((v) => { const d = new Date(`${v}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v); }, "not a day in the calendar");

/** `read` marks a part better read in the book itself than taught: an argument, an essay. */
export const DEPTHS = ["deep", "skim", "skip", "read"] as const;
/** The depths that are studied, and so have a place in the plan and a status. */
export const STUDIED: readonly Depth[] = ["deep", "skim"];
/** The last stage of a lesson; a concept under way records the stage it has reached. */
export const LAST_STAGE = 8;

const status = z.discriminatedUnion("state", [
  z.strictObject({ state: z.literal("todo") }),
  z.strictObject({ state: z.literal("doing"), stage: z.number().int().min(0).max(LAST_STAGE) }),
  z.strictObject({ state: z.literal("done"), date: day }),
]);

/** A file's name in the book's source/ folder: no folders, no hidden files. */
const fileName = line.max(120).regex(/^[^/\\.][^/\\]*$/, "a file name, not a path");
/** Where a concept is in the files the map was made from: the pages of one file, counted from 1. */
const pages = z.strictObject({ file: fileName, from: z.number().int().min(1), to: z.number().int().min(1) });

const concept = z.strictObject({
  slug,
  title: line,
  depth: z.enum(DEPTHS),
  /** Why this depth: how the concept meets the learner's work. */
  why: line,
  /** Present exactly when the concept is studied (deep or skim). */
  status: status.optional(),
  /** Only in a map made from files (`book.sources`): the pages its lesson is written from. */
  source: pages.optional(),
});

const chapter = z.strictObject({ number: z.number().int().min(1), title: line, concepts: z.array(concept).min(1) });
/** A book without parts has one part with no title. */
const part = z.strictObject({ title: line.optional(), chapters: z.array(chapter).min(1) });
/** One sitting. `also` is something done in it that is not a concept, such as a review of the whole book. */
const session = z.strictObject({ concepts: z.array(slug).min(1), also: line.optional() });

export const bookMap = z.strictObject({
  version: z.literal(0),
  book: z.strictObject({
    /** The folder name under books/. */
    slug,
    title: line,
    author: line,
    /** Which edition the map follows, and what to do if the learner holds another. */
    edition: line,
    /** What the map was written from: the tutor's knowledge, a table of contents the learner read out, the text itself. */
    basis: line,
    /**
     * The files the map was made from, kept in the book's source/ folder with their text beside them. Present
     * only when the book is studied from files the learner put in (lecture slides, notes) and not from the
     * tutor's own knowledge of a published book.
     */
    sources: z.array(z.strictObject({ file: fileName, pages: z.number().int().min(1) })).min(1).optional(),
  }),
  /** Anything else a reader of the map should know, one line each. */
  notes: z.array(line),
  plan: z.strictObject({ note: line.optional(), sessions: z.array(session).min(1) }),
  parts: z.array(part).min(1),
});

export type BookMap = z.infer<typeof bookMap>;
export type Concept = z.infer<typeof concept>;
export type Status = z.infer<typeof status>;
export type Depth = (typeof DEPTHS)[number];
export type Pages = z.infer<typeof pages>;

/** Every concept in the book's order, with the chapter it belongs to. */
export const conceptsOf = (map: BookMap) =>
  map.parts.flatMap((p) => p.chapters.flatMap((c) => c.concepts.map((concept) => ({ concept, chapter: c.number }))));
