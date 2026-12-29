/**
 * What the screen and the local server say to each other about the tutor.
 *
 *   GET  /api/status     is the tutor there, and is progress being saved?
 *   POST /api/evaluate   grade a written answer and say what the tutor says next
 *   POST /api/ask        answer a side question about the screen
 *   GET  /api/progress   where the learner left a lesson (?lesson=<path>)
 *   POST /api/progress   save where the learner is
 *   POST /api/finish     finish a lesson: study record, review cards, the map
 *   POST /api/restart    set a lesson's progress aside and start it again
 *   GET  /api/home       what to do today: cards due, lessons under way, the next concept
 *   GET  /api/review     the cards due today;  POST /api/review/question|answer|reveal|self
 *   GET  /api/map        a book's map (?book=);  POST /api/map/depth|move
 *   POST /api/generate   write a lesson for a concept, in the background;  GET /api/jobs, POST /api/jobs/cancel
 *   GET|POST /api/profile, /api/settings
 *   POST /api/flag       "this explanation is off", kept for mending the tutor's instructions
 *   POST /api/books/outline|draft, POST /api/books      adding a book
 *
 * A request names the lesson and the question; the server reads the rubric and the model answer from the
 * lesson file itself, so the screen never sends them.
 */
import { z } from "zod";
import type { Exchange } from "../engine/answer.ts";
import type { Evaluation, Try } from "../engine/evaluate.ts";
import type { Lang } from "../lang.ts";
import { lessonState, type Finish, type LessonState } from "../lesson/progress.ts";

export type { Evaluation, Exchange, Try };

/**
 * `engine` `off`: switched off for this run (the checks do this). `missing`: Claude Code is not installed.
 * `signed-out`: it is installed and nobody is signed in to it.
 * `saving` is false in a run that must leave the study folder as it is; then a lesson starts fresh every time.
 */
export type Status = {
  engine: "on" | "off" | "missing" | "signed-out"; saving: boolean;
  /** The study folder, for the settings screen. */
  folder?: string;
  /** The language the learner's settings name. Absent until the app has been opened once. */
  language?: Lang;
};

export const ANSWER_MAX = 4000;
export const QUESTION_MAX = 2000;
/** probe, probe, explain, and the restatement: a question takes four tries at most. */
export const TRIES_MAX = 4;

const lessonPath = z.string().regex(/^(examples|books\/[a-z0-9-]+)\/[a-z0-9-]+$/);
const blockId = z.string().regex(/^[a-z][a-z0-9-]*$/);

export const evaluateRequest = z.strictObject({
  lesson: lessonPath,
  /** The `free` question being answered. */
  block: blockId,
  answer: z.string().trim().min(1).max(ANSWER_MAX),
  earlier: z.array(z.strictObject({ answer: z.string().max(ANSWER_MAX), reply: z.string().max(ANSWER_MAX), move: z.enum(["probe", "explain"]) })).max(TRIES_MAX - 1).default([]),
});
export type EvaluateRequest = z.input<typeof evaluateRequest>;

export const askRequest = z.strictObject({
  lesson: lessonPath,
  /** The screen the learner is on. */
  step: blockId,
  /** The questions on that screen already answered. */
  answered: z.array(blockId).max(16).default([]),
  question: z.string().trim().min(1).max(QUESTION_MAX),
  earlier: z.array(z.strictObject({ question: z.string().max(QUESTION_MAX), reply: z.string().max(ANSWER_MAX) })).max(6).default([]),
});
export type AskRequest = z.input<typeof askRequest>;

const bookSlug = z.string().regex(/^[a-z][a-z0-9-]*$/).max(60);
const cardId = z.string().regex(/^[a-z0-9][a-z0-9-]*$/).max(160);
const tries = z.array(z.strictObject({ answer: z.string().max(ANSWER_MAX), reply: z.string().max(ANSWER_MAX), move: z.enum(["probe", "explain"]) })).max(TRIES_MAX - 1).default([]);

/** Review: the question a card is shown with, an answer for the tutor, the model answer, and a grade the learner gives. */
export const cardRequest = z.strictObject({ id: cardId });
export const cardAnswerRequest = z.strictObject({ id: cardId, answer: z.string().trim().min(1).max(ANSWER_MAX), earlier: tries });
export const cardSelfRequest = z.strictObject({ id: cardId, grade: z.enum(["again", "hard", "good"]) });

/** The map screen: a concept's depth, and its place in the order of study. */
export const depthRequest = z.strictObject({ book: bookSlug, concept: blockId, depth: z.enum(["deep", "skim", "skip", "read"]) });
export const moveRequest = z.strictObject({ book: bookSlug, concept: blockId, by: z.union([z.literal(-1), z.literal(1)]) });

/** "I already know this": the questions of a short check on a concept, and the learner's answers to them. */
export const knownRequest = z.strictObject({ book: bookSlug, concept: blockId });
export const knownAnswerRequest = z.strictObject({ book: bookSlug, concept: blockId, answers: z.array(z.string().max(ANSWER_MAX)).min(1).max(3) });
export type KnownOutcome = { results: { verdict: "correct" | "partial" | "wrong" | "unknown"; reply: string }[]; right: number; total: number };

/** Writing a lesson for a concept. `again` writes over one that is there. */
export const generateRequest = z.strictObject({ book: bookSlug, concept: blockId, again: z.boolean().default(false) });
export const jobRequest = z.strictObject({ id: z.string().max(120) });

export const profileRequest = z.strictObject({ text: z.string().trim().min(1).max(20_000) });
export const flagRequest = z.strictObject({ lesson: lessonPath, step: blockId, note: z.string().trim().max(1000).default("") });
export const openedRequest = z.strictObject({ lesson: lessonPath });

/** A new book: asking what the tutor knows of it, drafting its map from a checked table of contents, and keeping the map. */
const tocShape = z.array(z.strictObject({
  title: z.string().trim().max(300).nullable(),
  chapters: z.array(z.strictObject({ number: z.number().int().min(1).max(999), title: z.string().trim().min(1).max(300) })).min(1).max(60),
})).min(1).max(20);
export const outlineRequest = z.strictObject({ title: z.string().trim().min(1).max(300), author: z.string().trim().max(300).default("") });
export const draftRequest = z.strictObject({
  title: z.string().trim().min(1).max(300), author: z.string().trim().max(300), edition: z.string().trim().max(300),
  /** Whether the table of contents is the tutor's, checked by the learner, or typed in by the learner. */
  source: z.enum(["tutor", "learner"]),
  parts: tocShape,
});
/** A map drafted from files that are waiting (sources.ts). `title` may be left to the files. */
const sourceId = z.string().regex(/^[0-9a-f-]{36}$/);
export const sourceDraftRequest = z.strictObject({ source: sourceId, title: z.string().trim().max(300).default("") });
/** `source` names the waiting files a map was drafted from; they are kept with the book. */
export const bookRequest = z.strictObject({ slug: bookSlug, map: z.unknown(), source: sourceId.optional() });
/** One file taken in: the set it is in, the name it is kept under, its pages, and how many of them have no text to speak of. */
export type Received = { id: string; file: string; pages: number; thin: number };

export const progressRequest = z.strictObject({ lesson: lessonPath, state: lessonState });
export const restartRequest = z.strictObject({ lesson: lessonPath });
/**
 * What is saved for a lesson. `startAt` is the screen to open a lesson at when nothing is saved for it but the
 * book's map says the concept is under way (it was studied part-way with the tutor skills).
 */
export type Saved = { state: LessonState | null; finish: Finish | null; startAt: string | null; /** When the lesson was last saved. */ updatedAt: string | null };
/** A lesson's place in the list: the screen reached out of how many, and whether it is finished. */
export type Reached = { at: number; of: number; finished: boolean };

/** `reason` says more than the kind where the screen has a sentence of its own for it (a file that cannot be used). */
export type Failure = { error: { kind: "bad-request" | "not-found" | "off" | "busy" | "unfinished" | "not-installed" | "signed-out" | "limit" | "outdated" | "offline" | "timeout" | "failed" | "bad-output"; message: string; reason?: string } };

/** What a lesson screen needs from the tutor. `null` where a screen takes one means there is no tutor. */
export type Tutor = {
  evaluate(input: Omit<EvaluateRequest, "lesson">, signal?: AbortSignal): Promise<Evaluation>;
  ask(input: Omit<AskRequest, "lesson">, signal?: AbortSignal): Promise<string>;
};
