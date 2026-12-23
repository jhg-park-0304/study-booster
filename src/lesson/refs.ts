/**
 * Checks the schema cannot express: ids that must be unique, references that must resolve,
 * and numbers that must agree with each other. Returns every problem found, not just the first.
 */
import { QUESTION_TYPES, type Block, type Lesson } from "./schema.ts";

/** A warning is reported but does not fail the lesson. */
export type Issue = { path: string; message: string; level?: "warning" };

const isQuestion = (b: Block) => (QUESTION_TYPES as readonly string[]).includes(b.type);

function duplicates(values: string[]): string[] {
  const seen = new Set<string>();
  const dup = new Set<string>();
  for (const v of values) (seen.has(v) ? dup : seen).add(v);
  return [...dup];
}

export function checkReferences(lesson: Lesson, sandboxExists: (src: string) => boolean): Issue[] {
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  for (const d of duplicates(lesson.steps.map((s) => s.id))) add("steps", `step id "${d}" is used more than once`);

  // Block ids key the learner's saved answers, so they are unique across the whole lesson.
  const blockIds = lesson.steps.flatMap((s) => s.blocks.flatMap((b) => ("id" in b && b.id ? [b.id] : [])));
  for (const d of duplicates(blockIds)) add("steps", `block id "${d}" is used more than once`);

  let prevStage = -1;
  lesson.steps.forEach((step, si) => {
    if (step.stage < prevStage) add(`steps[${si}].stage`, `stage ${step.stage} comes after stage ${prevStage}`);
    prevStage = step.stage;

    const answered = new Set<string>();
    step.blocks.forEach((b, bi) => {
      const at = `steps[${si}].blocks[${bi}]`;

      if (b.revealAfter !== undefined && !answered.has(b.revealAfter)) {
        add(`${at}.revealAfter`, `"${b.revealAfter}" is not a question earlier in the same step`);
      }
      if (b.preview && b.revealAfter === undefined) add(`${at}.preview`, "preview needs revealAfter");
      if (isQuestion(b) && "id" in b && b.id) answered.add(b.id);

      switch (b.type) {
        case "choice": {
          const open = b.options.filter((o) => o.verdict === "open").length;
          if (open > 0 && open < b.options.length) add(`${at}.options`, "mix of open and graded options");
          if (open === 0 && !b.options.some((o) => o.verdict === "correct")) add(`${at}.options`, "no correct option");
          break;
        }
        case "numeric":
          for (const d of duplicates(b.fields.map((f) => f.id))) add(`${at}.fields`, `field id "${d}" is used more than once`);
          break;
        case "predict":
          if (b.min >= b.max) add(`${at}.min`, "min must be below max");
          if (b.answer < b.min || b.answer > b.max) add(`${at}.answer`, "answer is outside min..max");
          if (b.start !== undefined && (b.start < b.min || b.start > b.max)) add(`${at}.start`, "start is outside min..max");
          break;
        case "bars":
          for (const d of duplicates(b.views.map((v) => v.id))) add(`${at}.views`, `view id "${d}" is used more than once`);
          if (b.marker && b.marker.x > b.x.max) add(`${at}.marker.x`, "marker is beyond x.max");
          b.views.forEach((v, vi) =>
            v.bars.forEach((bar, ri) => {
              if (bar.x > b.x.max) add(`${at}.views[${vi}].bars[${ri}].x`, "bar is beyond x.max");
              if (bar.value > b.y.max) add(`${at}.views[${vi}].bars[${ri}].value`, "bar is taller than y.max");
            }),
          );
          break;
        case "flow": {
          const nodeIds = b.nodes.map((n) => n.id);
          for (const d of duplicates(nodeIds)) add(`${at}.nodes`, `node id "${d}" is used more than once`);
          for (const d of duplicates(b.scenes.map((s) => s.id))) add(`${at}.scenes`, `scene id "${d}" is used more than once`);
          b.scenes.forEach((scene, ci) => {
            const shown = new Set(scene.show ?? nodeIds);
            for (const n of scene.show ?? []) if (!nodeIds.includes(n)) add(`${at}.scenes[${ci}].show`, `"${n}" is not a node`);
            scene.edges.forEach((e, ei) => {
              for (const end of [e.from, e.to]) {
                if (!shown.has(end)) add(`${at}.scenes[${ci}].edges[${ei}]`, `"${end}" is not a node shown in this scene`);
              }
              if (e.scaled && !scene.param) add(`${at}.scenes[${ci}].edges[${ei}].scaled`, "scaled needs the scene to have a param");
            });
            const p = scene.param;
            if (p) {
              if (p.min >= p.max) add(`${at}.scenes[${ci}].param.min`, "min must be below max");
              if (p.start < p.min || p.start > p.max) add(`${at}.scenes[${ci}].param.start`, "start is outside min..max");
              if (p.scale === "log" && p.min <= 0) add(`${at}.scenes[${ci}].param.min`, "a log scale needs min above 0");
            }
          });
          break;
        }
        case "strip":
          if (b.explore) {
            if (b.strips.length !== 1) add(`${at}.explore`, "explore needs exactly one strip");
            if (b.views) add(`${at}.explore`, "explore and views cannot be combined");
            if (b.explore.min >= b.explore.max) add(`${at}.explore.min`, "min must be below max");
          }
          for (const d of duplicates((b.views ?? []).map((v) => v.id))) add(`${at}.views`, `view id "${d}" is used more than once`);
          break;
        case "sandbox":
          if (!sandboxExists(b.src)) add(`${at}.src`, `file not found: ${b.src}`);
          break;
      }
    });
  });

  return issues;
}
