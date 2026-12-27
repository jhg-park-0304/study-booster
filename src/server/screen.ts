/**
 * A lesson screen as plain text, for the tutor to read.
 *
 * The tutor sees what the learner sees: a block that is still closed is left out, and a question that has no
 * answer yet is given without its answer, so the tutor cannot hand it over by accident.
 */
import type { Block, Lesson, Step } from "../lesson/schema.ts";
import { tr } from "../lang.ts";

type Find = { step: Step; block: Block } | null;

/** A block by its id. Block ids are unique across a lesson (src/lesson/refs.ts). */
export function findBlock(lesson: Lesson, id: string): Find {
  for (const step of lesson.steps) for (const block of step.blocks) if ("id" in block && block.id === id) return { step, block };
  return null;
}

const STAGES_KO = ["예측 질문", "Big Picture", "Core Concepts", "Technical Depth", "내 시스템에 대입", "Trade-offs", "오해 점검", "Active Recall", "응용문제"];
const STAGES_EN = ["Prediction", "Big Picture", "Core Concepts", "Technical Depth", "In My System", "Trade-offs", "Misconceptions", "Active Recall", "Application"];
/** The stage names in the language in use. The same nine as the screen's (src/app/text.ts). */
export const stages = () => tr(STAGES_KO, STAGES_EN);

export const headingOf = (lesson: Lesson, step: Step) =>
  `Lesson: ${lesson.meta.title}${lesson.meta.chapter ? ` (${lesson.meta.chapter})` : ""}\nScreen: stage ${step.stage} ${stages()[step.stage]}, "${step.title}"`;

function line(b: Block, answered: ReadonlySet<string>): string {
  switch (b.type) {
    case "prose": return b.text;
    case "scenario": return `Scenario: ${b.text}`;
    case "choice": {
      const options = b.options.map((o, i) => `  ${"ABCD"[i]}. ${o.label}${answered.has(b.id) ? ` [${o.verdict}] ${o.feedback}` : ""}`).join("\n");
      return `Question (${answered.has(b.id) ? "answered" : "NOT ANSWERED YET"}): ${b.prompt}\n${options}`;
    }
    case "numeric": {
      const fields = b.fields.map((f) => `  ${f.label}${answered.has(b.id) ? ` = ${f.answer}${f.unit ?? ""}. ${f.explain}` : ""}`).join("\n");
      return `Question (${answered.has(b.id) ? "answered" : "NOT ANSWERED YET"}): ${b.prompt}\n${fields}`;
    }
    case "predict":
      return `Question (${answered.has(b.id) ? "answered" : "NOT ANSWERED YET"}): ${b.prompt}${answered.has(b.id) ? `\n  Answer: ${b.answer}${b.unit}. ${b.reveal}` : ""}`;
    case "free":
      return `Question (${answered.has(b.id) ? "answered" : "NOT ANSWERED YET"}): ${b.prompt}${answered.has(b.id) ? `\n  Model answer: ${b.modelAnswer}` : ""}`;
    case "strip": return `[Figure] ${b.caption ?? ""}`.trim();
    case "sandbox": return `[Figure] ${b.title}${b.caption ? `. ${b.caption}` : ""}`;
    default: return `[Figure] ${b.caption ?? ""}`.trim();
  }
}

/** The blocks of a screen that are open, given which of its questions have been answered. `before` stops ahead of that block. */
export function screenText(step: Step, answered: ReadonlySet<string>, before?: Block): string {
  const lines: string[] = [];
  for (const b of step.blocks) {
    if (b === before) break;
    if (b.revealAfter !== undefined && !answered.has(b.revealAfter)) continue;
    lines.push(line(b, answered));
  }
  return lines.join("\n\n");
}
