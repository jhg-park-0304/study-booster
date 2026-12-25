/**
 * A plain log of what the learner did, one JSON object to a line, in the study folder: log/events.jsonl.
 * It is what the numbers on the home screen and the notes on a study period are counted from.
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Places } from "./lessons.ts";

export type Event =
  | { kind: "review"; card: string; book: string; concept: string; grade: "again" | "hard" | "good"; by: "tutor" | "self"; due: string; on: string; boxBefore: number; boxAfter: number }
  | { kind: "lesson-finished"; lesson: string; right: number; total: number; on: string }
  | { kind: "lesson-opened"; lesson: string; on: string }
  | { kind: "flag"; lesson: string; step: string; note: string; on: string }
  | { kind: "lesson-generated"; book: string; concept: string; ok: boolean; minutes: number; costUsd: number; on: string }
  | { kind: "known-check"; book: string; concept: string; right: number; total: number; on: string };

const file = (places: Places) => join(places.studyHome, "log", "events.jsonl");

export function logEvent(places: Places, event: Event): void {
  try {
    mkdirSync(join(places.studyHome, "log"), { recursive: true });
    appendFileSync(file(places), JSON.stringify({ at: new Date().toISOString(), ...event }) + "\n");
  } catch (e) { console.error(`log: ${(e as Error).message}`); }
}

/** Every event, oldest first. A line that cannot be read is skipped. */
export function readEvents(places: Places): (Event & { at: string })[] {
  if (!existsSync(file(places))) return [];
  return readFileSync(file(places), "utf8").split("\n").flatMap((line) => { try { return line ? [JSON.parse(line)] : []; } catch { return []; } });
}
