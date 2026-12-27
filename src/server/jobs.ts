/**
 * Lesson generation, run in the background.
 *
 * Writing a lesson is the /lesson skill of this repository, run by the learner's own Claude Code without a
 * window, exactly as it was run when the lesson format was tried out (docs/m1-lesson-spec.md): in this
 * repository, with the study folder added, allowed to write files and to run the lesson check, and with no web
 * access. A deep lesson took about nineteen minutes then, so the screen starts a job and looks in on it.
 *
 * One lesson is written at a time. Jobs live in memory: a server that stops takes its job with it.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createWriteStream, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { today } from "../review/cards.ts";
import { readLesson, type Places } from "./lessons.ts";
import { logEvent } from "./log.ts";
import { lang, tr } from "../lang.ts";

export type Phase = "starting" | "reading" | "writing" | "checking" | "reviewing" | "fixing";
export type Job = {
  id: string; book: string; concept: string; title: string;
  state: "running" | "done" | "failed" | "cancelled";
  phase: Phase;
  startedAt: string; endedAt?: string;
  /** What Claude Code reported the run used. */
  costUsd?: number;
  /** Why it failed, for the learner. */
  error?: string;
  /** `ahead`: started by the server to have the next lessons ready (prepare.ts), not by the learner's button. */
  by?: "ahead";
};

/**
 * The model that writes lessons: the newest Opus, whatever Claude Code's own default is set to. A lesson is long,
 * careful work that Opus does well, and the largest model would use the learner's allowance up several times faster.
 * STUDY_LESSON_MODEL names another (an alias such as `sonnet`, or a full model id); empty leaves it to Claude Code.
 */
const LESSON_MODEL = process.env.STUDY_LESSON_MODEL ?? "opus";

/** The longest a lesson may take before it is stopped. */
const LIMIT_MS = 50 * 60_000;

export function createJobs(places: Places) {
  const jobs: Job[] = [];
  const children = new Map<string, ChildProcess>();
  let ended = () => {};
  process.on("exit", () => { for (const child of children.values()) child.kill(); });

  function start(book: string, concept: string, title: string, again: boolean, by?: "ahead"): Job {
    const job: Job = { id: `${Date.now().toString(36)}-${concept}`, book, concept, title, state: "running", phase: "starting", startedAt: new Date().toISOString(), ...(by ? { by } : {}) };
    jobs.unshift(job);
    jobs.splice(20);
    const logs = join(places.studyHome, "log", "generate");
    mkdirSync(logs, { recursive: true });
    const log = createWriteStream(join(logs, `${book}-${concept}-${job.id.split("-")[0]}.jsonl`));

    // A stand-in command for checks: it is run with the book and the concept and speaks the same stream.
    const stub = process.env.STUDY_GENERATE_CMD;
    const child = stub
      ? spawn(process.execPath, [stub, book, concept], { cwd: places.appRoot, env: { ...process.env, STUDY_HOME: places.studyHome }, stdio: ["ignore", "pipe", "pipe"] })
      : spawn("claude", [
        // The skill writes to ../personal unless it is told where the study folder is.
        "-p", `/lesson ${book} ${concept}${again ? " 다시" : ""}${resolve(places.studyHome) === resolve(places.appRoot, "..", "personal") ? "" : ` 학습폴더=${resolve(places.studyHome)}`}${lang() === "en" ? " 언어=en" : ""}`,
        "--add-dir", places.studyHome,
        "--permission-mode", "acceptEdits",
        "--allowedTools", "Bash(node scripts/check-lesson.ts:*)",
        "--disallowedTools", "WebSearch", "WebFetch",
        "--output-format", "stream-json", "--verbose",
        ...(LESSON_MODEL ? ["--model", LESSON_MODEL] : []),
      ], { cwd: places.appRoot, env: { ...process.env, STUDY_HOME: places.studyHome }, stdio: ["ignore", "pipe", "pipe"] });
    children.set(job.id, child);

    let wrote = false, checked = false, buffer = "", err = "", last = "";
    const read = (line: string) => {
      let event: any;
      try { event = JSON.parse(line); } catch { return; }
      if (event.type === "assistant") {
        for (const part of event.message?.content ?? []) {
          if (part.type !== "tool_use") continue;
          const name = String(part.name), input = JSON.stringify(part.input ?? {});
          if (name === "Write" || name === "Edit" || name === "MultiEdit") { job.phase = checked ? "fixing" : "writing"; wrote = true; }
          else if (name === "Bash" && input.includes("check-lesson")) { job.phase = "checking"; checked = true; }
          else if (name === "Agent" || name === "Task") job.phase = "reviewing";
          else if (!wrote) job.phase = "reading";
        }
      }
      if (event.type === "result") {
        job.costUsd = Number(event.total_cost_usd ?? 0);
        last = String(event.result ?? "");
        if (event.is_error) err = last || String(event.subtype ?? "");
      }
    };
    child.stdout!.on("data", (chunk: Buffer) => {
      log.write(chunk);
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop()!;
      lines.forEach(read);
    });
    child.stderr!.on("data", (chunk: Buffer) => { err += chunk; });
    const timer = setTimeout(() => { err = tr("50분 안에 끝나지 않아 멈췄습니다.", "Stopped: it did not finish within 50 minutes."); child.kill(); }, LIMIT_MS);
    const end = (failure?: string) => {
      if (job.state !== "running" && job.state !== "cancelled") return;
      clearTimeout(timer);
      children.delete(job.id);
      log.end();
      job.endedAt = new Date().toISOString();
      const minutes = Math.round((Date.parse(job.endedAt) - Date.parse(job.startedAt)) / 6000) / 10;
      if (job.state === "cancelled") return;
      // The lesson on disk decides: a run that says it finished but left no valid lesson has failed.
      const ok = !failure && readLesson(places, `books/${book}/${concept}`) !== null;
      job.state = ok ? "done" : "failed";
      if (!ok) job.error = (failure || err || last || tr("수업 파일이 만들어지지 않았습니다.", "No lesson file was made.")).trim().slice(0, 600);
      logEvent(places, { kind: "lesson-generated", book, concept, ok, minutes, costUsd: job.costUsd ?? 0, on: today() });
      ended();
    };
    child.on("error", (e: NodeJS.ErrnoException) => end(e.code === "ENOENT" ? tr("Claude Code를 찾지 못했습니다. 설치하고 로그인했는지 확인해 주세요.", "Claude Code was not found. Check that it is installed and signed in.") : e.message));
    child.on("close", (code) => { if (buffer) read(buffer); end(code === 0 ? undefined : err || last || tr(`claude가 ${code}로 끝났습니다.`, `claude exited with ${code}.`)); });
    return job;
  }

  return {
    list: (): Job[] => jobs,
    /** Called each time a lesson stops being written, however it ended. */
    whenEnded(run: () => void): void { ended = run; },
    running: (): Job | undefined => jobs.find((j) => j.state === "running"),
    start,
    cancel(id: string): boolean {
      const job = jobs.find((j) => j.id === id && j.state === "running");
      if (!job) return false;
      job.state = "cancelled";
      job.endedAt = new Date().toISOString();
      children.get(id)?.kill();
      ended();
      return true;
    },
  };
}
