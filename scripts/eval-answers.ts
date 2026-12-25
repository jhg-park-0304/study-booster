/**
 * Runs the tutor's grading on answers whose right grade is known, and says where it disagrees.
 *
 *   node scripts/eval-answers.ts [--runs=N] [--model=<name>] [--only=<text in the name>] [--show]
 *
 * Verdicts and moves are the firm part of a case. The words a reply must or must not contain are a rough net:
 * a reply can trip one without giving anything away, so read the reply (--show) before believing such a failure.
 *
 * Cases come from examples/eval/cases.json and, if it exists, the personal folder's eval/cases.json
 * (answers the learner really gave). Each case names the verdicts that are acceptable, the move expected,
 * and words the reply must or must not contain (a reply that probes must not hand over the answer).
 * Every run asks the learner's Claude Code once, so this uses the subscription. Exits 1 on a disagreement.
 */
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { evaluate, type EvaluateInput, type Move, type Verdict } from "../src/engine/evaluate.ts";

type Case = Pick<EvaluateInput, "question" | "context" | "answer" | "earlier"> & { name: string; expect: { verdict: Verdict[]; move?: Move; replyMust?: string[]; replyMustNot?: string[] } };
const flag = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const runs = Number(flag("runs") ?? 1), model = flag("model"), only = flag("only"), show = process.argv.includes("--show");
const APP = join(import.meta.dirname, "..");
const HOME = resolve(process.env.STUDY_HOME ?? join(APP, "..", "personal"));
const files = [join(APP, "examples", "eval", "cases.json"), join(HOME, "eval", "cases.json")].filter(existsSync);
const cases = files.flatMap((f) => JSON.parse(readFileSync(f, "utf8")) as Case[]).filter((c) => !only || c.name.includes(only));

const jobs = cases.flatMap((c) => Array.from({ length: runs }, () => c));
const results: { c: Case; problems: string[]; verdict?: Verdict; ms?: number; cost?: number; reply?: string; gap?: string; marks?: string }[] = [];
const models = new Set<string>();
let next = 0;
// A few at a time: each one starts a process.
await Promise.all(Array.from({ length: 4 }, async () => {
  while (next < jobs.length) {
    const c = jobs[next++]!;
    try {
      const e = await evaluate({ ...c, model });
      const problems: string[] = [];
      for (const m of e.timing.models) models.add(m);
      if (!c.expect.verdict.includes(e.verdict)) problems.push(`verdict ${e.verdict}, expected ${c.expect.verdict.join(" or ")}`);
      if (c.expect.move && e.move !== c.expect.move) problems.push(`move ${e.move}, expected ${c.expect.move}`);
      for (const p of c.expect.replyMust ?? []) if (!new RegExp(p, "i").test(e.reply)) problems.push(`reply lacks /${p}/`);
      for (const p of c.expect.replyMustNot ?? []) if (new RegExp(p, "i").test(e.reply)) problems.push(`reply gives away /${p}/`);
      results.push({ c, problems, verdict: e.verdict, ms: e.timing.ms, cost: e.timing.costUsd, reply: e.reply, gap: e.gap, marks: e.points.map((p) => p.met).join(",") + (e.errors.length ? ` +${e.errors.length} error(s)` : "") });
    } catch (err) {
      results.push({ c, problems: [`failed: ${(err as Error).message}`] });
    }
  }
}));

for (const c of cases) {
  const mine = results.filter((r) => r.c === c), bad = mine.filter((r) => r.problems.length);
  console.log(`${bad.length ? "FAIL" : "ok  "}  ${c.name}  [${mine.map((r) => r.verdict ?? "error").join(", ")}]`);
  for (const r of bad) for (const p of r.problems) console.log(`        ${p}`);
  if (show || bad.length) for (const r of show ? mine : bad) if (r.reply) console.log(`        marks: ${r.marks}\n        gap:   ${r.gap}\n        reply: ${r.reply}`);
}
const timed = results.filter((r) => r.ms !== undefined).map((r) => r.ms!).sort((a, b) => a - b);
const failed = results.filter((r) => r.problems.length).length;
console.log(`\nmodels: ${[...models].join(", ") || "none"}`);
console.log(`${results.length - failed} of ${results.length} runs agree` + (timed.length ? ` | time per answer: median ${(timed[Math.floor(timed.length / 2)]! / 1000).toFixed(1)}s, slowest ${(timed.at(-1)! / 1000).toFixed(1)}s | cost estimate ${results.reduce((s, r) => s + (r.cost ?? 0), 0).toFixed(2)} USD` : ""));
process.exit(failed ? 1 : 0);
