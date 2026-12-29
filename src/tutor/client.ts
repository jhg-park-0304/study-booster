/** The screen's side of the tutor: calls to the local server (protocol.ts). */
import type { Evaluation, Failure, Received, Status, Tutor } from "./protocol.ts";
import { tr } from "../lang.ts";
import { FILE_MAX_MB, FILES_MAX } from "./limits.ts";

/** A tutor call that did not produce an answer. `message` is for the learner. */
export class TutorError extends Error {
  kind: Failure["error"]["kind"] | "unreachable";
  /** The server's own word for a file that cannot be used (FILE_REASONS). */
  reason?: string;
  constructor(kind: TutorError["kind"], message: string, reason?: string) { super(message); this.kind = kind; this.reason = reason; }
}

const REASONS: Partial<Record<TutorError["kind"], string>> = {
  unreachable: tr("앱의 서버에 닿지 않습니다.", "The app's server could not be reached."),
  off: tr("튜터가 꺼져 있습니다.", "The tutor is off."),
  "not-installed": tr("Claude Code를 찾지 못했습니다. 설치하고 로그인했는지 확인해 주세요.", "Claude Code was not found. Check that it is installed and signed in."),
  "signed-out": tr("Claude Code에 로그인되어 있지 않습니다. 터미널에서 claude를 실행해 로그인한 뒤 다시 시도해 주세요.", "Claude Code is not signed in. Run claude in a terminal, sign in, then try again."),
  limit: tr("Claude 사용량 한도에 닿았습니다. 한도가 풀린 뒤 다시 시도해 주세요.", "You have reached your Claude usage limit. Try again after it resets."),
  outdated: tr("설치된 Claude Code가 오래되어 이 앱과 맞지 않습니다. 터미널에서 claude update를 실행한 뒤 다시 시도해 주세요.", "The installed Claude Code is too old for this app. Run claude update in a terminal, then try again."),
  offline: tr("Claude에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.", "Could not connect to Claude. Check your internet connection and try again."),
  "bad-output": tr("튜터의 답이 정해진 형식에 맞지 않았습니다. 다시 시도해 주세요.", "The tutor's answer did not have the right shape. Try again."),
  timeout: tr("튜터의 답이 너무 오래 걸려 멈췄습니다.", "The tutor's answer took too long and was stopped."),
  busy: tr("튜터가 앞선 질문에 아직 답하고 있습니다.", "The tutor is still answering an earlier question."),
};

/** Why a file put in to study from cannot be used (src/server/sources.ts). */
const FILE_REASONS: Record<string, string> = {
  "not-pdf": tr("PDF 파일이 아닙니다.", "This is not a PDF file."),
  "too-large": tr(`파일 하나는 ${FILE_MAX_MB}MB까지 올릴 수 있습니다.`, `A file can be up to ${FILE_MAX_MB}MB.`),
  "too-many": tr(`한 번에 ${FILES_MAX}개까지 올릴 수 있습니다.`, `You can upload up to ${FILES_MAX} files at a time.`),
  locked: tr("암호가 걸린 PDF입니다. 암호를 푼 파일을 올려 주세요.", "This PDF is password-protected. Upload a copy with the password removed."),
  unreadable: tr("PDF를 읽지 못했습니다. 파일이 손상됐을 수 있습니다.", "Could not read the PDF. The file may be damaged."),
  "no-text": tr("글자를 읽지 못했습니다. 스캔한 그림으로 된 PDF로 보입니다. 글자를 선택할 수 있는 PDF만 쓸 수 있습니다.", "Could not read any text. This looks like a PDF made of scanned images. Only PDFs with selectable text can be used."),
  "too-long": tr("자료가 한 번에 계획하기에는 너무 깁니다. 파일을 나눠 몇 개씩 올려 주세요.", "The material is too long to plan in one go. Split it up and upload a few files at a time."),
  gone: tr("올린 파일이 남아 있지 않습니다. 파일을 다시 올려 주세요.", "The uploaded files are no longer there. Upload them again."),
};
const reasonOf = (data: unknown, fallback: string) => {
  const error = (data as Failure | null)?.error;
  const known = (error?.reason && FILE_REASONS[error.reason]) || REASONS[error?.kind ?? "failed"];
  // When the app has no sentence for it, what was said is shown as it is: it is all there is to go on. A limit says when it resets.
  const said = !error?.message ? "" : error.kind === "limit" || !known ? ` (${error.message})` : "";
  return `${known || fallback}${said}`;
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
  throw new TutorError(kind, REASONS[kind] ?? tr("앱의 서버가 답하지 못했습니다.", "The app's server could not answer."));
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
  throw new TutorError((data as Failure | null)?.error?.kind ?? "failed", reasonOf(data, tr("튜터가 답하지 못했습니다.", "The tutor could not answer.")), (data as Failure | null)?.error?.reason);
}

/** Puts in one file to study from, into the set `id` or into a new one. The file goes as it is; its text is read on this machine. */
export async function sendFile(file: File, id?: string, signal?: AbortSignal): Promise<Received> {
  let response: Response;
  try {
    response = await fetch(`/api/sources?name=${encodeURIComponent(file.name)}${id ? `&id=${id}` : ""}`, { method: "POST", headers: { "Content-Type": "application/pdf" }, body: file, signal });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new TutorError("unreachable", REASONS.unreachable!);
  }
  const data: unknown = await response.json().catch(() => null);
  if (response.ok && data) return data as Received;
  throw new TutorError((data as Failure | null)?.error?.kind ?? "failed", reasonOf(data, tr("파일을 올리지 못했습니다.", "Could not upload the file.")), (data as Failure | null)?.error?.reason);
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
