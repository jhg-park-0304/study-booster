/** The screen's side of the tutor: calls to the local server (protocol.ts). */
import type { Evaluation, Failure, Status, Tutor } from "./protocol.ts";

/** A tutor call that did not produce an answer. `message` is for the learner. */
export class TutorError extends Error {
  kind: Failure["error"]["kind"] | "unreachable";
  constructor(kind: TutorError["kind"], message: string) { super(message); this.kind = kind; }
}

const REASONS: Partial<Record<TutorError["kind"], string>> = {
  unreachable: "앱의 서버에 닿지 않습니다.",
  off: "튜터가 꺼져 있습니다.",
  "not-installed": "Claude Code를 찾지 못했습니다. 설치하고 로그인했는지 확인해 주세요.",
  timeout: "튜터의 답이 너무 오래 걸려 멈췄습니다.",
  busy: "튜터가 앞선 질문에 아직 답하고 있습니다.",
};

/** Reads from the local server. A failure carries a message for the learner, as with `post`. */
export async function get<T>(path: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try { response = await fetch(path, { signal }); } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new TutorError("unreachable", REASONS.unreachable!);
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && data !== null) return data as T;
  const kind = (data as Failure | null)?.error?.kind ?? "failed";
  throw new TutorError(kind, REASONS[kind] ?? "앱의 서버가 답하지 못했습니다.");
}

export async function post<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new TutorError("unreachable", REASONS.unreachable!);
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && data) return data as T;
  const kind = (data as Failure | null)?.error?.kind ?? "failed";
  throw new TutorError(kind, REASONS[kind] ?? "튜터가 답하지 못했습니다.");
}

/**
 * Whether the tutor is there and whether progress is kept. Anything short of a clear yes counts as no: the
 * lesson falls back to self-checking and lasts only as long as it stays open.
 */
export async function appStatus(): Promise<Status> {
  try {
    const response = await fetch("/api/status");
    if (response.ok) return (await response.json()) as Status;
  } catch { /* falls through */ }
  return { engine: "off", saving: false };
}

/** The tutor for one lesson, by the lesson's path ("books/ddia/replication-lag"). */
export function tutorFor(lesson: string): Tutor {
  return {
    evaluate: (input, signal) => post<Evaluation>("/api/evaluate", { lesson, ...input }, signal),
    ask: async (input, signal) => (await post<{ reply: string }>("/api/ask", { lesson, ...input }, signal)).reply,
  };
}
