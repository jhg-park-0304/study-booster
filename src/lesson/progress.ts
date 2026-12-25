/**
 * What the learner has done in a lesson: the screen they are on, their answers, and what they asked the tutor.
 * The screen keeps this as the lesson goes and the server writes it to the study folder, so a lesson closed
 * half-way opens where it was left, and finishing it has the whole session to write the record from.
 *
 * An answer keeps every try, not only the last: the first try is what the review schedule and the study record
 * go by, because a question got right on the third try was not known.
 */
import { z } from "zod";
import type { Block, Lesson } from "./schema.ts";

const id = z.string().regex(/^[a-z][a-z0-9-]*$/);
const long = z.string().max(4000);

/** Every option picked, in order; the last one is the one showing. The index after the last option is "모르겠다". */
const choiceAnswer = z.strictObject({ type: z.literal("choice"), picks: z.array(z.number().int().min(0).max(8)).min(1).max(40) });
/** `attempts` holds what was in the fields at each check with every field filled. `values` is what is in them now. */
const numericAnswer = z.strictObject({
  type: z.literal("numeric"),
  values: z.array(z.string().max(40)).max(4),
  attempts: z.array(z.array(z.string().max(40)).max(4)).max(40),
  gaveUp: z.boolean(),
});
/** `guess` is null when the learner said they did not know. */
const predictAnswer = z.strictObject({ type: z.literal("predict"), guess: z.number().nullable() });
const freeTry = z.strictObject({
  answer: long,
  verdict: z.enum(["correct", "partial", "wrong", "unknown"]),
  points: z.array(z.strictObject({ met: z.enum(["yes", "partly", "no"]), evidence: long })).max(5),
  errors: z.array(long).max(3),
  gap: long,
  reply: long,
  move: z.enum(["probe", "explain", "advance"]),
});
/** `end` says how the question was left when not by the tutor: checked by the learner against the rubric, or given up. */
const freeAnswer = z.strictObject({
  type: z.literal("free"),
  tries: z.array(freeTry).max(4),
  end: z.enum(["self", "gaveUp"]).nullable(),
  /** What the learner wrote when they checked it themselves. */
  selfAnswer: long.optional(),
});
export const answerShape = z.discriminatedUnion("type", [choiceAnswer, numericAnswer, predictAnswer, freeAnswer]);
export type Answer = z.infer<typeof answerShape>;
export type AnswerOf<T extends Answer["type"]> = Extract<Answer, { type: T }>;
export type FreeTry = z.infer<typeof freeTry>;

/** What the screen sends to be saved. */
export const lessonState = z.strictObject({
  /** The screen in view. */
  step: id,
  visited: z.array(id).max(60),
  answers: z.record(id, answerShape),
  /** Questions put to the tutor on the side, with the screen they were asked on. */
  asked: z.array(z.strictObject({ step: id, question: z.string().max(2000), reply: long })).max(200),
  /** What the learner wrote, on coming back to the lesson, about where they had got to; with the screen they came back to. */
  recalls: z.array(z.strictObject({ at: z.string(), step: id, text: long })).max(30).optional(),
});
export type LessonState = z.infer<typeof lessonState>;

/** What finishing the lesson did. */
export const finishShape = z.strictObject({
  at: z.string(),
  /** Questions got right on the first try, out of those with a right answer. */
  firstTry: z.strictObject({ right: z.number().int(), total: z.number().int(), missed: z.array(id) }),
  /** Ids of the review cards made, and the day they first come up. Empty for a lesson outside a book. */
  cards: z.array(z.string()),
  firstDue: z.string().nullable(),
  /** The study record's file name, and whether the tutor wrote it or it holds the plain results only. */
  record: z.strictObject({ file: z.string(), by: z.enum(["tutor", "plain"]) }).nullable(),
  /** What happened to the concept in the book's map. */
  map: z.enum(["done", "already-done", "not-in-map", "none"]),
});
export type Finish = z.infer<typeof finishShape>;

/** The file in the study folder. */
export const progressFile = z.strictObject({
  version: z.literal(0),
  lesson: z.string(),
  /** Of the lesson file this progress belongs to. Progress on a lesson that has since been rewritten is not carried over. */
  lessonHash: z.string(),
  startedAt: z.string(),
  updatedAt: z.string(),
  ...lessonState.shape,
  finish: finishShape.optional(),
});
export type ProgressFile = z.infer<typeof progressFile>;

type Question = Extract<Block, { type: "choice" | "numeric" | "predict" | "free" }>;
export const isQuestionBlock = (b: Block): b is Question => b.type === "choice" || b.type === "numeric" || b.type === "predict" || b.type === "free";

/** Whether a saved answer opens the way on, as it did when it was given. */
export function isAnswered(answer: Answer | undefined): boolean {
  if (!answer) return false;
  switch (answer.type) {
    case "choice": return answer.picks.length > 0;
    case "numeric": return answer.attempts.length > 0 || answer.gaveUp;
    case "predict": return true;
    case "free": return answer.end !== null || answer.tries.at(-1)?.move === "advance";
  }
}

export const numericMark = (field: { answer: number; tolerance?: number }, raw: string): "empty" | "ok" | "no" =>
  raw.trim() === "" ? "empty" : Math.abs(parseFloat(raw) - field.answer) <= (field.tolerance ?? 0) ? "ok" : "no";

/**
 * How the first try at a question went. `open` is a question with no right answer (a prediction, a choice whose
 * options are all open), which counts neither for nor against.
 */
export function firstTry(block: Question, answer: Answer | undefined): "right" | "missed" | "open" | "none" {
  if (!answer || answer.type !== block.type) return "none";
  if (block.type === "choice" && answer.type === "choice") {
    if (!block.options.some((o) => o.verdict === "correct")) return "open";
    return block.options[answer.picks[0]!]?.verdict === "correct" ? "right" : "missed";
  }
  if (block.type === "numeric" && answer.type === "numeric") {
    const first = answer.attempts[0];
    return first && block.fields.every((f, i) => numericMark(f, first[i] ?? "") === "ok") ? "right" : "missed";
  }
  if (block.type === "predict") return "open";
  if (block.type === "free" && answer.type === "free") {
    // An answer the learner checked themselves has no grade to go by.
    if (answer.tries.length === 0) return answer.end === "self" ? "open" : "missed";
    return answer.tries[0]!.verdict === "correct" ? "right" : "missed";
  }
  return "none";
}

/** First-try results over a whole lesson, in the lesson's order. */
export function firstTries(lesson: Lesson, answers: Record<string, Answer>) {
  const all = lesson.steps.flatMap((step) => step.blocks.filter(isQuestionBlock).map((block) => ({ step, block, answer: answers[block.id], result: firstTry(block, answers[block.id]) })));
  const counted = all.filter((q) => q.result === "right" || q.result === "missed");
  return { all, right: counted.filter((q) => q.result === "right").length, total: counted.length, missed: counted.filter((q) => q.result === "missed").map((q) => q.block.id) };
}
