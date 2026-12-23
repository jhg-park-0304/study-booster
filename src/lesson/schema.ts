/**
 * Lesson spec v0. The prose version, with the reasoning behind each choice, is docs/lesson-spec.md.
 *
 * Objects are strict: a key the spec does not name is an error, so a generated lesson cannot
 * carry fields the screen silently ignores.
 */
import { z } from "zod";

/** Inline text. `**bold**` and `` `code` `` are the only markup; HTML is not rendered. */
const text = z.string().min(1);
const id = z.string().regex(/^[a-z][a-z0-9-]*$/, "lowercase letters, digits and hyphens");

/** Chart colours carry meaning, not decoration: `primary` for the ordinary case, `accent` for the costly one. */
const tone = z.enum(["primary", "accent"]);
/** `open` marks a question with no right answer, such as a stage 0 prediction. */
const verdict = z.enum(["correct", "partial", "wrong", "open"]);

/** `revealAfter` hides a block until that question is answered; `preview` shows it dimmed instead. */
const gate = {
  revealAfter: id.optional(),
  preview: z.boolean().optional(),
};

const legend = z.array(z.strictObject({ tone, label: text })).min(1).max(2);
const figureNote = z.strictObject({ verdict, text });

// ── text ─────────────────────────────────────────────────────────────────────────────────────

const prose = z.strictObject({
  type: z.literal("prose"),
  text,
  /** `aside` is small supporting text; `note` is a boxed remark and may carry a `label`. */
  tone: z.enum(["body", "aside", "note"]).optional(),
  label: text.optional(),
  /** Set by review when a claim could not be confirmed. Shown to the learner as "불확실". */
  uncertain: text.optional(),
  ...gate,
});

const scenario = z.strictObject({
  type: z.literal("scenario"),
  text,
  uncertain: text.optional(),
  ...gate,
});

// ── questions ────────────────────────────────────────────────────────────────────────────────

const choice = z.strictObject({
  type: z.literal("choice"),
  id,
  prompt: text,
  note: text.optional(),
  options: z.array(z.strictObject({ label: text, verdict, feedback: text })).min(2).max(4),
  hint: text.optional(),
  /** Shown when the learner picks "모르겠다", which the screen adds as the last option. */
  giveUp: text,
  ...gate,
});

const numeric = z.strictObject({
  type: z.literal("numeric"),
  id,
  prompt: text,
  fields: z
    .array(
      z.strictObject({
        id,
        label: text,
        answer: z.number(),
        tolerance: z.number().nonnegative().optional(),
        unit: text.optional(),
        /** Expression that recomputes `answer`. See "check 식" in docs/lesson-spec.md. */
        check: z.string().min(1).optional(),
        /** Shown once the field is right. */
        explain: text,
        /** Shown while the field is wrong. Points at where to look; never states the answer. */
        nudge: text.optional(),
      }),
    )
    .min(1)
    .max(4),
  hint: text,
  giveUp: text,
  feedback: z.strictObject({ allCorrect: text, otherwise: text }),
  ...gate,
});

const predict = z.strictObject({
  type: z.literal("predict"),
  id,
  prompt: text,
  min: z.number(),
  max: z.number(),
  start: z.number().optional(),
  unit: text,
  answer: z.number(),
  /** A guess within this distance of `answer` counts as close. */
  tolerance: z.number().nonnegative(),
  check: z.string().min(1).optional(),
  /** How the answer is obtained, in a few words. Shown next to the answer. */
  answerNote: text.optional(),
  feedback: z.strictObject({ close: text, high: text, low: text }).optional(),
  /** The point of the exercise, shown after the comparison. */
  reveal: text,
  giveUp: text,
  hint: text.optional(),
  ...gate,
});

const free = z.strictObject({
  type: z.literal("free"),
  id,
  prompt: text,
  /** What a full answer must contain. The live tutor grades against these. */
  rubric: z.array(text).min(1).max(5),
  /** Wrong lines of reasoning to expect, each with a question that exposes the flaw. */
  pitfalls: z.array(z.strictObject({ logic: text, probe: text })).max(4).optional(),
  hint: text,
  giveUp: text,
  modelAnswer: text,
  ...gate,
});

// ── figures ──────────────────────────────────────────────────────────────────────────────────

/** `unit` follows a value read off this axis, e.g. "분" in "11분". */
const axis = z.strictObject({ label: text, unit: text.optional(), max: z.number().positive(), ticks: z.array(z.number()).min(2) });

const bars = z.strictObject({
  type: z.literal("bars"),
  id: id.optional(),
  legend: legend.optional(),
  x: axis,
  y: axis,
  /** A vertical reference line, such as the mean. */
  marker: z.strictObject({ x: z.number(), label: text }).optional(),
  /** One view is a plain chart. Several views become a toggle over the same axes. */
  views: z
    .array(
      z.strictObject({
        id,
        label: text,
        bars: z.array(z.strictObject({ x: z.number(), value: z.number().nonnegative(), tone })).min(1),
        note: text.optional(),
      }),
    )
    .min(1)
    .max(4),
  viewsLabel: text.optional(),
  caption: text.optional(),
  ...gate,
});

const flow = z.strictObject({
  type: z.literal("flow"),
  id: id.optional(),
  legend: legend.optional(),
  /** Nodes sit in columns, left to right. A `stack` stands for many instances of the same thing. */
  nodes: z
    .array(
      z.strictObject({
        id,
        label: text,
        col: z.number().int().min(0).max(3),
        shape: z.enum(["box", "stack"]).optional(),
      }),
    )
    .min(2)
    .max(8),
  scenes: z
    .array(
      z.strictObject({
        id,
        label: text,
        /** Node ids drawn in this scene. Omitted means all of them. */
        show: z.array(id).min(2).optional(),
        edges: z
          .array(
            z.strictObject({
              from: id,
              to: id,
              tone,
              /** One request that turns into many: drawn as a bundle of lines. */
              many: z.boolean().optional(),
              /** Line weight follows the scene's `param`. */
              scaled: z.boolean().optional(),
              /** When the edge plays. Defaults to its position in the list; edges sharing a step play together. */
              step: z.number().int().min(1).optional(),
              label: text.optional(),
            }),
          )
          .min(1),
        text,
        aside: text.optional(),
        /** One slider. `{value}` in `readout` is its current value. */
        param: z
          .strictObject({
            label: text,
            min: z.number(),
            max: z.number(),
            start: z.number(),
            scale: z.enum(["linear", "log"]),
            unit: text,
            readout: text,
            /** Remarks that apply while the value is inside [min, max]. */
            notes: z.array(z.strictObject({ min: z.number().optional(), max: z.number().optional(), text })).optional(),
          })
          .optional(),
        note: z.strictObject({ label: text.optional(), text }).optional(),
      }),
    )
    .min(1)
    .max(4),
  viewsLabel: text.optional(),
  caption: text.optional(),
  ...gate,
});

/** Items sorted by a measure and drawn as one bar, with a marker at a percentile. */
const strip = z.strictObject({
  title: text,
  /** In sorted order. `value` is what every item in the segment measures, e.g. "1분". */
  segments: z.array(z.strictObject({ count: z.number().int().positive(), tone, value: text })).min(1).max(3),
  /** Percentile, 0 to 100. */
  marker: z.number().min(0).max(100),
  left: text,
  right: text,
});

const strips = z.strictObject({
  type: z.literal("strip"),
  id: id.optional(),
  legend: legend.optional(),
  markerLabel: text.optional(),
  strips: z.array(strip).min(1).max(3),
  /** Lets the learner move the marker. `readout` may use {p}, {value} and {rank}. Needs exactly one strip. */
  explore: z
    .strictObject({ label: text, min: z.number().min(0), max: z.number().max(100), readout: text })
    .optional(),
  /** Alternatives to compare. A view may add strips below the base ones. None is selected at first. */
  views: z
    .array(z.strictObject({ id, label: text, add: z.array(strip).max(2).optional(), note: figureNote.optional() }))
    .min(2)
    .max(3)
    .optional(),
  viewsLabel: text.optional(),
  caption: text.optional(),
  ...gate,
});

const sandbox = z.strictObject({
  type: z.literal("sandbox"),
  id: id.optional(),
  /** An HTML fragment next to the lesson file. See "sandbox 계약" in docs/lesson-spec.md. */
  src: z.string().regex(/^sandbox\/[a-z0-9-]+\.html$/, "sandbox/<name>.html"),
  /** What the simulation shows, for screen readers and for review. */
  title: text,
  caption: text.optional(),
  ...gate,
});

export const block = z.discriminatedUnion("type", [
  prose, scenario, choice, numeric, predict, free, bars, flow, strips, sandbox,
]);

// ── lesson ───────────────────────────────────────────────────────────────────────────────────

const step = z.strictObject({
  id,
  /** 0 예측 질문 · 1 Big Picture · 2 Core Concepts · 3 Technical Depth · 4 내 시스템에 대입
   *  5 Trade-offs · 6 오해 점검 · 7 Active Recall · 8 응용문제 */
  stage: z.number().int().min(0).max(8),
  title: text,
  blocks: z.array(block).min(1).max(8),
});

const meta = z.strictObject({
  book: id,
  concept: id,
  title: text,
  chapter: text.optional(),
  depth: z.enum(["deep", "skim"]),
  /** What the content rests on: the tutor's own knowledge of the book, or the source text. */
  basis: z.enum(["tutor-knowledge", "source-text"]),
  edition: text.optional(),
  author: z.enum(["tutor", "hand"]),
  createdAt: z.iso.date(),
  /** Covers only some stages. Composition checks are skipped. */
  partial: z.boolean().optional(),
  note: text.optional(),
});

const card = z.strictObject({ type: z.enum(["recall", "apply"]), q: text, a: text });

export const lesson = z.strictObject({
  specVersion: z.literal(0),
  meta,
  steps: z.array(step).min(1),
  cards: z.array(card),
});

export type Lesson = z.infer<typeof lesson>;
export type Step = z.infer<typeof step>;
export type Block = z.infer<typeof block>;

export const QUESTION_TYPES = ["choice", "numeric", "predict", "free"] as const;
