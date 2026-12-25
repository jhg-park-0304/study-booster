/**
 * Reads and writes a book's map in the study folder. map.json is the map; map.md beside it is written from it,
 * and both are written together, after the whole map has passed its checks, so the two cannot drift apart.
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Issue } from "../lesson/refs.ts";
import { checkMap } from "./checks.ts";
import { renderMap } from "./markdown.ts";
import { bookMap, conceptsOf, type BookMap, type Status } from "./schema.ts";

export const mapFiles = (studyHome: string, book: string) => {
  const dir = join(studyHome, "books", book);
  return { json: join(dir, "map.json"), md: join(dir, "map.md") };
};

/** A map that cannot be used, with every reason. */
export class MapError extends Error {
  issues: Issue[];
  constructor(message: string, issues: Issue[] = []) { super(message); this.issues = issues; }
}

/** Holds a map to its shape and its rules. Warnings are returned; anything worse throws. */
export function validateMap(data: unknown, book: string): { map: BookMap; warnings: Issue[] } {
  const parsed = bookMap.safeParse(data);
  if (!parsed.success) throw new MapError("the map does not have the right shape", parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })));
  const issues = checkMap(parsed.data);
  if (parsed.data.book.slug !== book) issues.push({ path: "book.slug", message: `is "${parsed.data.book.slug}" but the folder is "${book}"` });
  const errors = issues.filter((i) => i.level !== "warning");
  if (errors.length) throw new MapError("the map breaks its rules", issues);
  return { map: parsed.data, warnings: issues };
}

export function loadMap(studyHome: string, book: string): { map: BookMap; warnings: Issue[] } {
  const { json } = mapFiles(studyHome, book);
  if (!existsSync(json)) throw new MapError(`no map at ${json}`);
  let data: unknown;
  try { data = JSON.parse(readFileSync(json, "utf8")); } catch (e) { throw new MapError(`cannot read as JSON: ${(e as Error).message}`); }
  return validateMap(data, book);
}

const replace = (file: string, text: string) => { writeFileSync(`${file}.tmp`, text); renameSync(`${file}.tmp`, file); };
export function saveMap(studyHome: string, map: BookMap): void {
  const { json, md } = mapFiles(studyHome, map.book.slug);
  replace(json, JSON.stringify(map, null, 2) + "\n");
  replace(md, renderMap(map));
}

/** A concept's status, or undefined if the book has no such concept. */
export function statusOf(map: BookMap, slug: string): { studied: boolean; status?: Status } | undefined {
  const found = conceptsOf(map).find(({ concept }) => concept.slug === slug);
  return found && { studied: found.concept.status !== undefined, status: found.concept.status };
}

/**
 * Sets one concept's status and writes the map. The map is checked again as a whole first, so a bad stage or
 * date, or a status on a concept that is not studied, never reaches the file.
 */
export function setStatus(studyHome: string, book: string, slug: string, status: Status): void {
  const { map } = loadMap(studyHome, book);
  const found = conceptsOf(map).find(({ concept }) => concept.slug === slug);
  if (!found) throw new MapError(`"${slug}" is not a concept in ${book}`);
  found.concept.status = status;
  saveMap(studyHome, validateMap(map, book).map);
}
