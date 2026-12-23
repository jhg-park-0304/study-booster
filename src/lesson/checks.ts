/**
 * Checks that read a lesson without drawing it: do the answers recompute, is the lesson put together
 * the way the tutoring method asks, and does a sandbox fragment keep to its contract.
 * Drawing checks live in scripts/render-check.ts.
 */
import { ExprError, evaluate } from "./expr.ts";
import type { Issue } from "./refs.ts";
import { QUESTION_TYPES, type Block, type Lesson } from "./schema.ts";

const plain = (text: string) => text.replace(/\*\*|`/g, "");
const decimalsOf = (n: number) => (String(n).split(".")[1] ?? "").length;

// ── calculation ──────────────────────────────────────────────────────────────────────────────

/** Recomputes every answer that carries a `check` and compares at the precision the answer is written in. */
export function checkCalculations(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];
  const verify = (path: string, answer: number, check: string | undefined) => {
    if (check === undefined) {
      issues.push({ path, level: "warning", message: `answer ${answer} has no check expression, so nothing recomputes it` });
      return;
    }
    try {
      const value = evaluate(check);
      if (Number(value.toFixed(decimalsOf(answer))) !== answer) {
        issues.push({ path, message: `answer is ${answer} but "${check}" works out to ${Number(value.toFixed(6))}` });
      }
    } catch (e) {
      if (!(e instanceof ExprError)) throw e;
      issues.push({ path, message: `check "${check}": ${e.message}` });
    }
  };
  lesson.steps.forEach((step, si) =>
    step.blocks.forEach((b, bi) => {
      const at = `steps[${si}].blocks[${bi}]`;
      if (b.type === "predict") verify(at, b.answer, b.check);
      if (b.type === "numeric") b.fields.forEach((f, fi) => verify(`${at}.fields[${fi}]`, f.answer, f.check));
    }),
  );
  return issues;
}

// ── composition ──────────────────────────────────────────────────────────────────────────────

/** Stages a lesson must contain. A skim lesson compresses the method to prediction, picture, core, trade-offs and recall. */
const REQUIRED_STAGES = { deep: [0, 1, 2, 3, 4, 5, 6, 7, 8], skim: [0, 1, 2, 5, 7] } as const;
const CARD_RANGE = { deep: [3, 6], skim: [1, 2] } as const;
const MAX_SANDBOXES = 2;
/**
 * Characters a screen may ask the learner to read before they do anything.
 * The hand-written baseline runs 120 to 235 per screen; 400 leaves room without becoming a page of a book.
 */
export const MAX_READING = 400;

const isInteractive = (b: Block): boolean =>
  (QUESTION_TYPES as readonly string[]).includes(b.type)
  || b.type === "sandbox"
  || (b.type === "bars" && b.views.length > 1)
  || (b.type === "flow" && (b.scenes.length > 1 || b.scenes.some((s) => s.param)))
  || (b.type === "strip" && (b.explore !== undefined || b.views !== undefined));

/**
 * How much there is to read, in Korean characters. Technical terms are written in English, and an English
 * word takes about twice the letters of the same word in Hangul ("partition", "파티션"), so Latin letters
 * count half. Otherwise the limit would push lessons back to transliterating their terms.
 */
export function reading(text: string): number {
  const shown = plain(text);
  return shown.length - Math.floor((shown.match(/[A-Za-z]/g)?.length ?? 0) / 2);
}

/** What the learner reads up front: explanations, prompts and options. Feedback is not counted; it appears on demand. */
export function readingLength(b: Block): number {
  switch (b.type) {
    case "prose": case "scenario": return reading(b.text);
    case "choice": return reading(b.prompt + (b.note ?? "")) + b.options.reduce((n, o) => n + reading(o.label), 0);
    case "numeric": return reading(b.prompt) + b.fields.reduce((n, f) => n + reading(f.label), 0);
    case "predict": case "free": return reading(b.prompt);
    // Scenes are read one at a time, so the longest one sets the load.
    case "flow": return Math.max(...b.scenes.map((s) => reading(s.text + (s.aside ?? ""))));
    default: return 0;
  }
}

export function checkComposition(lesson: Lesson): Issue[] {
  const issues: Issue[] = [];

  lesson.steps.forEach((step, si) => {
    // "한 번에 한 걸음": every screen gives the learner something to do, not only something to read.
    if (!step.blocks.some(isInteractive)) {
      issues.push({ path: `steps[${si}]`, message: "the screen has no question and nothing to operate" });
    }
    const load = step.blocks.reduce((n, b) => n + readingLength(b), 0);
    if (load > MAX_READING) {
      issues.push({ path: `steps[${si}]`, message: `${load} characters of reading (Latin letters count half); the limit is ${MAX_READING}. Split the screen` });
    }
  });

  const sandboxes = lesson.steps.flatMap((s) => s.blocks).filter((b) => b.type === "sandbox").length;
  if (sandboxes > MAX_SANDBOXES) issues.push({ path: "steps", message: `${sandboxes} sandbox blocks; the limit is ${MAX_SANDBOXES} per lesson` });

  // A partial lesson is a fragment by declaration, so what it must contain as a whole is not checked.
  if (!lesson.meta.partial) {
    const present = new Set(lesson.steps.map((s) => s.stage));
    const missing = REQUIRED_STAGES[lesson.meta.depth].filter((s) => !present.has(s));
    if (missing.length) issues.push({ path: "steps", message: `a ${lesson.meta.depth} lesson needs stages ${missing.join(", ")}` });
    const [least, most] = CARD_RANGE[lesson.meta.depth];
    if (lesson.cards.length < least || lesson.cards.length > most) {
      issues.push({ path: "cards", message: `a ${lesson.meta.depth} lesson needs ${least} to ${most} review cards, found ${lesson.cards.length}` });
    }
  }
  return issues;
}

// ── sandbox source ───────────────────────────────────────────────────────────────────────────

/**
 * Patterns a sandbox fragment may not contain. The frame's isolation and CSP stop most of these at run
 * time; refusing them here keeps a fragment from depending on something that will be blocked, and closes
 * the one gap the frame leaves open (sending itself to another address).
 */
const FORBIDDEN: [RegExp, string][] = [
  [/<\s*(html|head|body)\b/i, "is a fragment: no <html>, <head> or <body>"],
  [/<\s*(iframe|object|embed|link|base|meta|form|img|video|audio|source)\b/i, "may not embed or load other content"],
  [/\b(?:src|href|action|srcset)\s*=/i, "may not reference other files or addresses"],
  [/(?:https?:)?\/\/[\w.-]+\.[a-z]{2,}/i, "may not contain a web address"],
  [/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts)\b|\bimport\s*\(|^\s*import\s/m, "may not use the network or load code"],
  [/\b(?:localStorage|sessionStorage|indexedDB|caches)\b|document\s*\.\s*cookie/, "may not use storage"],
  // A leading dot means a property of something else (rect.top), which is fine.
  [/(?<![.\w])(?:parent|top|opener)\s*[.[]|window\s*\.\s*(?:parent|top|opener)\b|\bframeElement\b|postMessage/, "may not reach outside its frame"],
  [/(?<![.\w])location\b|(?:window|document)\s*\.\s*location\b|\bwindow\s*\.\s*open\b|(?<![.\w])history\s*\./, "may not navigate"],
  [/\beval\s*\(|\bnew\s+Function\b|\bsetInterval\b/, "may not use eval, Function, or a repeating timer"],
  [/(?:fill|stroke|color|background|border)[\w-]*\s*[:=]\s*["'`]?\s*(?:#[0-9a-f]{3,8}\b|rgba?\(|hsla?\()/i, "must take colours from the provided variables, not literal values"],
];

export function checkSandboxSource(src: string, source: string): Issue[] {
  const issues: Issue[] = [];
  for (const [pattern, rule] of FORBIDDEN) {
    const match = pattern.exec(source);
    if (match) issues.push({ path: src, message: `a sandbox ${rule} (found "${match[0].trim().slice(0, 40)}")` });
  }
  const scripts = source.match(/<\s*script\b/gi)?.length ?? 0;
  if (scripts !== 1) issues.push({ path: src, message: `a sandbox has exactly one <script>, found ${scripts}` });
  return issues;
}
