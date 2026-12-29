/**
 * Asks the learner's own Claude Code one question and gets back data in a given shape.
 *
 * The engine does not log in and holds no credentials: it runs the `claude` command the learner has already
 * installed and signed in to, without a window. For these calls Claude has no tools and reads no project
 * settings, memory, skills or MCP servers, so a call is text in and data out and cannot touch the disk.
 * (Checked against Claude Code 2.1.346; the Agent SDK is not used because its documentation expects an API key.)
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { tr } from "../lang.ts";

export type Ask<T> = {
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  /** A model alias or name for `--model`. Left out, Claude Code's own default is used. */
  model?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
};
export type Reply<T> = { value: T; ms: number; costUsd: number; models: string[] };
export class EngineError extends Error {
  kind: "not-installed" | "signed-out" | "limit" | "outdated" | "offline" | "timeout" | "failed" | "bad-output";
  constructor(kind: EngineError["kind"], message: string) { super(message); this.kind = kind; }
}

/**
 * What stopped Claude, read from what it said. It has no code for these, only a sentence, and the learner can do
 * something about each of them, so they are told apart where the sentence is known. Anything else stays "failed"
 * and the sentence itself is shown.
 */
export function whyFailed(said: string): EngineError["kind"] {
  if (/not logged in|run \/login|invalid api key|authentication_error|oauth token/i.test(said)) return "signed-out";
  if (/(hit|reached) your .{0,40}limit|usage limit|limit reached|out of (extra )?usage|credit balance is too low/i.test(said)) return "limit";
  if (/unknown (option|argument)/i.test(said)) return "outdated";
  if (/connection error|unable to connect|fetch failed|ENOTFOUND|ECONNRE|ETIMEDOUT|EAI_AGAIN/i.test(said)) return "offline";
  return "failed";
}
const failedWith = (said: string, fallback: string) => new EngineError(whyFailed(said), said.trim().slice(0, 400) || fallback);

/**
 * In English the learner's own text, the screen and the book can still be Korean, and a reply tends to follow the
 * language of what was just read. So the language is said once more, after everything else.
 */
const LAST_WORD = () => tr("", "\n\nUnless the instructions say otherwise, write your own words in English, whatever language the material above is in. Titles, names and quoted text keep the language they are in.");

/** An empty folder to run in, so nothing of the project is in reach. */
const EMPTY = join(tmpdir(), "study-booster-engine");

export function ask<T>({ system, prompt, schema, model, timeoutMs = 90_000, signal }: Ask<T>): Promise<Reply<T>> {
  mkdirSync(EMPTY, { recursive: true });
  const args = [
    "-p", "--output-format", "json",
    "--json-schema", JSON.stringify(z.toJSONSchema(schema, { target: "draft-7" })),
    "--system-prompt", system,
    "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence",
    ...(model ? ["--model", model] : []),
  ];
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: EMPTY, env: { ...process.env, CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1" }, stdio: ["pipe", "pipe", "pipe"] });
    let out = "", err = "", settled = false;
    const finish = (fn: () => void) => { if (settled) return; settled = true; clearTimeout(timer); signal?.removeEventListener("abort", abort); fn(); };
    const timer = setTimeout(() => { child.kill(); finish(() => reject(new EngineError("timeout", `no answer within ${timeoutMs / 1000}s`))); }, timeoutMs);
    const abort = () => { child.kill(); finish(() => reject(new EngineError("failed", "cancelled"))); };
    signal?.addEventListener("abort", abort);
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { err += d; });
    child.on("error", (e: NodeJS.ErrnoException) => finish(() => reject(new EngineError(e.code === "ENOENT" ? "not-installed" : "failed",
      e.code === "ENOENT" ? "the `claude` command was not found; install Claude Code and sign in" : e.message))));
    child.on("close", (code) => finish(() => {
      let result: Record<string, unknown>;
      try { const parsed = JSON.parse(out); result = Array.isArray(parsed) ? parsed.at(-1) : parsed; }
      catch { return reject(failedWith(err || out, `claude exited ${code} and said nothing`)); }
      if (code !== 0 || result.is_error) return reject(failedWith(String(result.result || err), `claude reported ${String(result.subtype)}`));
      const value = schema.safeParse(result.structured_output);
      if (!value.success) return reject(new EngineError("bad-output", `the answer did not have the asked shape: ${value.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`));
      resolve({ value: value.data, ms: Date.now() - started, costUsd: Number(result.total_cost_usd ?? 0), models: Object.keys((result.modelUsage as object) ?? {}) });
    }));
    child.stdin.end(prompt + LAST_WORD());
  });
}
