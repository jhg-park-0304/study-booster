/**
 * Files to study from: lecture slides, lecture notes, a paper, a chapter, as PDF.
 *
 * A published book is taught from what the tutor knows of it. A file the learner puts in is taught from the file:
 * the tutor may never have seen it, so its text is what the map is drafted from and what each lesson is written
 * from. A file that comes in is kept as it is, and the text of its pages is written beside it, once, for the
 * tutor to read.
 *
 * Files wait in the study folder's incoming/ until the learner keeps the book made from them; then they move to
 * that book's source/ folder. What is left waiting for more than a day is thrown away.
 *
 * Only text is taken out. A scanned file has none, and is turned away with the reason rather than read badly.
 */
import { randomUUID } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, openSync, readSync, closeSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { join } from "node:path";
import { extractText, getDocumentProxy } from "unpdf";
import type { Places } from "./lessons.ts";
import { FILE_MAX_MB, FILES_MAX } from "../tutor/limits.ts";

/** Why a file or a set of files cannot be used. The screen has a sentence for each. */
export type SourceReason = "not-pdf" | "too-large" | "too-many" | "locked" | "unreadable" | "no-text" | "too-long" | "gone";
export class SourceError extends Error {
  reason: SourceReason;
  constructor(reason: SourceReason, message: string) { super(message); this.reason = reason; }
}

const FILE_MAX = FILE_MAX_MB * 1024 * 1024;
/** A page with fewer characters than this has no text to speak of: a figure, or a scan. */
const THIN = 20;
/** How much text one draft is given, in tokens as roughly counted below. Past it, each page is cut to its first lines. */
const DRAFT_MAX = 90_000;
/** How much of each page is given when it is cut. The later ones are for one file so long that the first is still too much. */
const HEAD_CHARS = [260, 180, 120, 80];
/** How many files one draft plans. More are planned in several drafts, which are put together (books.ts). */
const DRAFT_FILES = 12;
/** How many drafts one set may take. Each is a call to Claude. */
const DRAFTS_MAX = 8;
const KEPT_MS = 24 * 60 * 60_000;

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const incoming = (places: Places) => join(places.studyHome, "incoming");
const marker = (n: number) => `==== ${n}쪽 ====`;
const MARKER = /^==== (\d+)쪽 ====$/;

export type SourceFile = { file: string; pages: string[] };
export type Received = { id: string; file: string; pages: number; thin: number };

/** A name that is safe as a file in the study folder and still the learner's own: no folders, no hidden files, ends in .pdf. */
export function safeName(name: string): string {
  const base = name.normalize("NFC").split(/[/\\]/).pop()!.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  const stem = base.replace(/\.pdf$/i, "").slice(0, 100).trim() || "file";
  return `${stem}.pdf`;
}

/** A rough count of tokens: a letter outside ASCII (Korean) as one, four ASCII characters as one. */
const tokens = (text: string) => { const wide = text.match(/[^\u0000-\u007f]/g)?.length ?? 0; return wide + (text.length - wide) / 4; };

const clean = (text: string) => text.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

async function pagesOf(file: string): Promise<string[]> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try { pdf = await getDocumentProxy(new Uint8Array(readFileSync(file)), { verbosity: 0 }); }
  catch (e) {
    if ((e as Error).name === "PasswordException") throw new SourceError("locked", "the file is locked with a password");
    throw new SourceError("unreadable", `the file could not be read as a PDF: ${(e as Error).message}`);
  }
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    return text.map(clean);
  } catch (e) { throw new SourceError("unreadable", `the text of the file could not be read: ${(e as Error).message}`); }
  finally { await pdf.loadingTask.destroy().catch(() => {}); }
}

function sweep(places: Places): void {
  const root = incoming(places);
  if (!existsSync(root)) return;
  for (const name of readdirSync(root)) {
    const dir = join(root, name);
    try { if (ID.test(name) && Date.now() - statSync(dir).mtimeMs > KEPT_MS) rmSync(dir, { recursive: true, force: true }); } catch { /* another time */ }
  }
}

const folder = (places: Places, id: string) => {
  if (!ID.test(id)) throw new SourceError("gone", "no such set of files");
  return join(incoming(places), id);
};
const filesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".pdf")).sort((a, b) => statSync(join(dir, a)).birthtimeMs - statSync(join(dir, b)).birthtimeMs || a.localeCompare(b)) : []);

/**
 * Takes one file as the body of a request, into the set `id` or into a new set, and reads its text.
 * A file that cannot be used leaves nothing behind.
 */
export async function receive(places: Places, req: IncomingMessage, name: string, id?: string): Promise<Received> {
  sweep(places);
  const set = id ?? randomUUID();
  const dir = folder(places, set);
  if (id && !existsSync(dir)) throw new SourceError("gone", "no such set of files");
  const there = filesIn(dir);
  if (there.length >= FILES_MAX) throw new SourceError("too-many", `a set holds at most ${FILES_MAX} files`);
  let file = safeName(name);
  for (let n = 2; there.includes(file); n++) file = safeName(name).replace(/\.pdf$/, ` (${n}).pdf`);
  mkdirSync(dir, { recursive: true });
  const part = join(dir, `${file}.part`), kept = join(dir, file);
  const drop = () => { rmSync(part, { force: true }); rmSync(kept, { force: true }); if (!id && !filesIn(dir).length) rmSync(dir, { recursive: true, force: true }); };
  try {
    await new Promise<void>((resolve, reject) => {
      const out = createWriteStream(part);
      let size = 0;
      req.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > FILE_MAX) { req.unpipe(out); out.destroy(); reject(new SourceError("too-large", `a file may be at most ${FILE_MAX_MB} MB`)); req.resume(); }
      });
      req.on("error", reject);
      req.on("aborted", () => reject(new Error("the upload was cut off")));
      out.on("error", reject);
      out.on("finish", resolve);
      req.pipe(out);
    });
    const head = Buffer.alloc(5), fd = openSync(part, "r");
    try { readSync(fd, head, 0, 5, 0); } finally { closeSync(fd); }
    if (head.toString("latin1") !== "%PDF-") throw new SourceError("not-pdf", "the file is not a PDF");
    renameSync(part, kept);
    const pages = await pagesOf(kept);
    const thin = pages.filter((p) => p.length < THIN).length;
    if (!pages.length || thin === pages.length || pages.join("").length < pages.length * THIN) throw new SourceError("no-text", "the file has no text to read; it looks like a scan");
    writeFileSync(kept.replace(/\.pdf$/, ".txt"), pages.map((p, i) => `${marker(i + 1)}\n${p}`).join("\n\n") + "\n");
    return { id: set, file, pages: pages.length, thin };
  } catch (e) { drop(); throw e; }
}

function read(dir: string, file: string): SourceFile {
  const pages: string[] = [];
  for (const line of readFileSync(join(dir, file.replace(/\.pdf$/, ".txt")), "utf8").split("\n")) {
    if (MARKER.test(line)) pages.push(""); else if (pages.length) pages[pages.length - 1] += `${line}\n`;
  }
  return { file, pages: pages.map((p) => p.trim()) };
}

/** The files of a set that is waiting, in the order they came in, with the text of their pages. */
export function waiting(places: Places, id: string): SourceFile[] {
  const dir = folder(places, id);
  const files = filesIn(dir);
  if (!files.length) throw new SourceError("gone", "no such set of files");
  return files.map((file) => read(dir, file));
}

/** What one draft is made from: some of the files, in order, as the text the tutor is given. */
export type Batch = { files: SourceFile[]; text: string; digest: boolean };

/**
 * The files as the tutor is given them to draft a map from. Text from a file is the learner's material and can
 * say anything, so nothing in it can close the tags it is put in. Files too long to give whole are given as the
 * first lines of each page, and `digest` says so. A set too large for one draft comes back as several batches.
 */
export function forDraft(files: SourceFile[]): Batch[] {
  const safe = (text: string) => text.replaceAll("</", "<​/");
  const put = (of: SourceFile[], cut?: number) => of.map((f) => `<file name="${f.file.replaceAll('"', "'")}" pages="${f.pages.length}">\n${f.pages.map((p, i) => `[${i + 1}] ${safe(cut && p.length > cut ? `${p.slice(0, cut)} …` : p)}`).join("\n\n")}\n</file>`).join("\n\n");
  // Batches of about the same number of files, so that the last is not left with one.
  const each = Math.ceil(files.length / Math.ceil(files.length / DRAFT_FILES));
  const groups: SourceFile[][] = [];
  let room = 0;
  for (const file of files) {
    const cost = tokens(put([file], HEAD_CHARS[0]));
    const last = groups.at(-1);
    if (last && last.length < each && cost <= room) { last.push(file); room -= cost; } else { groups.push([file]); room = DRAFT_MAX - cost; }
  }
  const tooLong = () => new SourceError("too-long", "the files are too long to plan in one go; put in fewer at a time");
  if (groups.length > DRAFTS_MAX) throw tooLong();
  return groups.map((group) => {
    const whole = put(group);
    if (tokens(whole) <= DRAFT_MAX) return { files: group, text: whole, digest: false };
    for (const cut of HEAD_CHARS) { const heads = put(group, cut); if (tokens(heads) <= DRAFT_MAX) return { files: group, text: heads, digest: true }; }
    throw tooLong();
  });
}

/** Moves the named files of a waiting set into a book's source/ folder, with their text, and clears the set away. */
export function adopt(places: Places, id: string, book: string, files: string[]): void {
  const from = folder(places, id), to = join(places.studyHome, "books", book, "source");
  mkdirSync(to, { recursive: true });
  for (const file of files) for (const name of [file, file.replace(/\.pdf$/, ".txt")]) renameSync(join(from, name), join(to, name));
  rmSync(from, { recursive: true, force: true });
}

/** Whether every one of these files is waiting in the set. */
export const holds = (places: Places, id: string, files: string[]) => { try { const there = filesIn(folder(places, id)); return files.every((f) => there.includes(f)); } catch { return false; } };
