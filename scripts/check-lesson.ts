/**
 * Checks lesson files against everything a lesson must satisfy before a learner sees it.
 *
 *   node scripts/check-lesson.ts <lesson.json> [more.json ...] [--render] [--shots=<folder>]
 *
 * In order: structure, references, calculations, composition, sandbox source. With --render the lesson
 * is also drawn in a browser (see render-check.ts); that step is skipped for a file that already failed.
 * --shots saves a picture of every screen, for a person or a reviewer to look at.
 * Exits 1 if any file has an error. Warnings are printed but do not fail the file.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { checkCalculations, checkComposition, checkSandboxSource } from "../src/lesson/checks.ts";
import { checkReferences, type Issue } from "../src/lesson/refs.ts";
import { lesson as lessonSchema } from "../src/lesson/schema.ts";

const args = process.argv.slice(2);
const shots = args.find((a) => a.startsWith("--shots="))?.slice("--shots=".length);
const render = args.includes("--render") || shots !== undefined;
const files = args.filter((a) => !a.startsWith("--"));
if (files.length === 0) {
  console.error("usage: node scripts/check-lesson.ts <lesson.json> [more.json ...] [--render] [--shots=<folder>]");
  process.exit(2);
}

async function check(file: string): Promise<Issue[]> {
  let data: unknown;
  try {
    data = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    return [{ path: "", message: `cannot read as JSON: ${(e as Error).message}` }];
  }
  const parsed = lessonSchema.safeParse(data);
  if (!parsed.success) return parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
  const lesson = parsed.data;
  const dir = dirname(file);

  const references = checkReferences(lesson, (src) => existsSync(join(dir, src)));
  // The remaining checks assume ids and references hold.
  if (references.length) return references;

  const issues = [...checkCalculations(lesson), ...checkComposition(lesson)];
  const sandboxes = new Set(lesson.steps.flatMap((s) => s.blocks).flatMap((b) => (b.type === "sandbox" ? [b.src] : [])));
  for (const src of sandboxes) issues.push(...checkSandboxSource(src, readFileSync(join(dir, src), "utf8")));

  if (render && !issues.some((i) => i.level !== "warning")) {
    const { renderCheck } = await import("./render-check.ts");
    issues.push(...await renderCheck(file, lesson, shots));
  }
  return issues;
}

let failed = false;
for (const file of files) {
  const issues = await check(file);
  const errors = issues.filter((i) => i.level !== "warning");
  if (errors.length) failed = true;
  console.log(`${errors.length ? "FAIL" : "ok  "}  ${file}${render && !errors.length ? "  (drawn)" : ""}`);
  for (const i of issues) console.log(`  ${i.level === "warning" ? "warning " : ""}${i.path || "(file)"}: ${i.message}`);
}
process.exit(failed ? 1 : 0);
