/** A finished lesson as text: each question in order, with what the learner did at every try. The record is written from this. */
import { firstTry, isQuestionBlock, numericMark, type Answer, type LessonState } from "../lesson/progress.ts";
import type { Block, Lesson } from "../lesson/schema.ts";
import { stages } from "./screen.ts";

type Question = Extract<Block, { type: "choice" | "numeric" | "predict" | "free" }>;
const FIRST = { right: "right on the first try", missed: "not right on the first try", open: "no right answer", none: "not answered" } as const;

/** What happened at one question. `learner:` lines carry the learner's own words, exactly. */
export function questionLines(block: Question, answer: Answer | undefined): string[] {
  const out = [`Question (${block.type}): ${block.prompt}`];
  if (!answer || answer.type !== block.type) return [...out, "  (not answered)"];
  out.push(`  result: ${FIRST[firstTry(block, answer)]}`);
  if (block.type === "choice" && answer.type === "choice") {
    answer.picks.forEach((pick, i) => {
      const option = block.options[pick];
      out.push(option ? `  pick ${i + 1}: "${option.label}" [${option.verdict}] feedback shown: ${option.feedback}` : `  pick ${i + 1}: said they did not know. shown: ${block.giveUp}`);
    });
  } else if (block.type === "numeric" && answer.type === "numeric") {
    answer.attempts.forEach((values, i) => out.push(`  check ${i + 1}: ${block.fields.map((f, k) => `${f.label} = learner wrote ${values[k] ?? ""} (${numericMark(f, values[k] ?? "")}; answer ${f.answer}${f.unit ?? ""})`).join("; ")}`));
    if (answer.gaveUp) out.push(`  said they did not know. shown: ${block.giveUp}`);
  } else if (block.type === "predict" && answer.type === "predict") {
    out.push(answer.guess === null ? "  said they did not know" : `  guessed ${answer.guess}${block.unit}; the answer is ${block.answer}${block.unit}`, `  shown: ${block.reveal}`);
  } else if (block.type === "free" && answer.type === "free") {
    out.push(`  what a full answer contains: ${block.rubric.map((r, i) => `(${i + 1}) ${r}`).join(" ")}`);
    answer.tries.forEach((t, i) => {
      out.push(`  try ${i + 1}, learner: ${t.answer}`);
      out.push(`  try ${i + 1}, graded ${t.verdict}; points ${t.points.map((p) => p.met).join(", ") || "-"}${t.errors.length ? `; wrong statements: ${t.errors.join(" / ")}` : ""}${t.gap ? `; gap: ${t.gap}` : ""}`);
      out.push(`  try ${i + 1}, tutor (${t.move === "probe" ? "asked back" : t.move === "explain" ? "explained" : "closed"}): ${t.reply}`);
    });
    if (answer.end === "gaveUp") out.push(`  said they did not know. shown: ${block.giveUp}`);
    if (answer.end === "self") out.push(`  checked by the learner against the rubric, without the tutor${answer.selfAnswer ? `. learner: ${answer.selfAnswer}` : ""}`);
    out.push(`  model answer: ${block.modelAnswer}`);
  }
  return out;
}

export function transcriptOf(lesson: Lesson, state: LessonState): string {
  const parts = [`Lesson: ${lesson.meta.title}${lesson.meta.chapter ? ` (${lesson.meta.chapter})` : ""}, depth ${lesson.meta.depth}`];
  const visited = new Set(state.visited);
  const skipped = lesson.steps.filter((s) => !visited.has(s.id));
  if (skipped.length) parts.push(`This session started part-way through the lesson. Stages ${[...new Set(skipped.map((s) => s.stage))].join(", ")} were ${skipped.length === lesson.steps.filter((s) => skipped.some((k) => k.stage === s.stage)).length ? "" : "partly "}done before, outside this session, and are not in this transcript.`);
  for (const step of lesson.steps) {
    const questions = step.blocks.filter(isQuestionBlock);
    if (!questions.length || !visited.has(step.id)) continue;
    parts.push([`[stage ${step.stage} ${stages()[step.stage]}] ${step.title}`, ...questions.flatMap((b) => questionLines(b, state.answers[b.id]))].join("\n"));
  }
  if (state.asked.length) {
    const title = (id: string) => lesson.steps.find((s) => s.id === id)?.title ?? id;
    parts.push(["Side questions to the tutor:", ...state.asked.flatMap((a) => [`  on "${title(a.step)}", learner: ${a.question}`, `  tutor: ${a.reply}`])].join("\n"));
  }
  if (state.recalls?.length) {
    const title = (id: string) => lesson.steps.find((s) => s.id === id)?.title ?? id;
    parts.push(["Coming back to the lesson after a break, the learner was asked to recall where they had got to, before seeing it:", ...state.recalls.map((r) => `  back at "${title(r.step)}", learner: ${r.text}`)].join("\n"));
  }
  parts.push(["The lesson's own review cards:", ...(lesson.cards.length ? lesson.cards.map((c) => `  (${c.type}) ${c.q}`) : ["  (none)"])].join("\n"));
  return parts.join("\n\n");
}

/** Everything the learner wrote in words, for checking quotes against. */
export function learnerTexts(state: LessonState): string[] {
  return [
    ...Object.values(state.answers).flatMap((a) => (a.type === "free" ? [...a.tries.map((t) => t.answer), ...(a.selfAnswer ? [a.selfAnswer] : [])] : [])),
    ...state.asked.map((a) => a.question),
    ...(state.recalls ?? []).map((r) => r.text),
  ];
}
