/**
 * One sitting at one lesson, on the screen's side: what the learner has done so far (src/lesson/progress.ts),
 * kept in step with the study folder through the local server.
 *
 * Every change is saved a moment after it happens, and at once when the window is closed. A run that saves
 * nothing still has a session; it lasts as long as the lesson stays open.
 */
import type { Answer, Finish, LessonState } from "../lesson/progress.ts";
import type { Lesson } from "../lesson/schema.ts";
import type { Failure, Reached, Saved } from "./protocol.ts";

/** How long after a change the save goes out. Typing a number into a field is several changes. */
const SAVE_AFTER_MS = 400;
/** A request that outlives its page may carry this much and no more. */
const KEEPALIVE_MAX = 60_000;

export type Session = {
  /** Tells one sitting from the next: the same lesson started again is another sitting. */
  readonly key: string;
  /** Whether what happens here reaches the study folder. Without it a lesson cannot be finished. */
  readonly saving: boolean;
  /** What the learner has done, as it stands now. */
  readonly state: LessonState;
  /** What finishing did, once the lesson is finished. */
  readonly finish: Finish | null;
  /** The learner moved to a screen. */
  moved(step: string, visited: string[]): void;
  /** The learner did something at a question. */
  record(id: string, answer: Answer): void;
  /** The learner asked the tutor something on the side and got a reply. */
  asked(entry: LessonState["asked"][number]): void;
  /** On coming back to the lesson, the learner wrote where they had got to. */
  recalled(text: string): void;
  /** Writes the study record, the review cards and the map. Finishing twice does the work once. */
  finishLesson(): Promise<Finish>;
  /** Sets this sitting aside so the lesson starts from its first screen. */
  restart(): Promise<void>;
  /** Sends what is not saved yet, now. For when the window or the lesson is being closed. */
  flush(): void;
};

type Options = {
  /** Called when the place in the lesson changes, for the lesson list. */
  onReached?: (reached: Reached) => void;
  /** Called after each save with whether it got through. */
  onSaved?: (ok: boolean) => void;
};

const JSON_HEADERS = { "Content-Type": "application/json" };

/** What is saved for a lesson. Nothing, when the server cannot be asked. */
export async function loadSaved(lesson: string): Promise<Saved> {
  try {
    const response = await fetch(`/api/progress?lesson=${encodeURIComponent(lesson)}`);
    if (response.ok) return (await response.json()) as Saved;
  } catch { /* falls through */ }
  return { state: null, finish: null, startAt: null, updatedAt: null };
}

let sittings = 0;

export function openSession(path: string, lesson: Lesson, saved: Saved, saving: boolean, options: Options = {}): Session {
  // A lesson with nothing saved opens at its first screen, or where the book's map says the concept had got to.
  const first = lesson.steps.find((s) => s.id === saved.startAt)?.id ?? lesson.steps[0]!.id;
  const known = saved.state && lesson.steps.some((s) => s.id === saved.state!.step) ? saved.state : null;
  let state: LessonState = known ?? { step: first, visited: [first], answers: {}, asked: [] };
  let finish = known ? saved.finish : null;
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sending: Promise<void> = Promise.resolve();

  const reached = () => options.onReached?.({ at: lesson.steps.findIndex((s) => s.id === state.step) + 1, of: lesson.steps.length, finished: finish !== null });
  const body = () => JSON.stringify({ lesson: path, state });
  const send = async (keepalive = false) => {
    if (!dirty) return;
    dirty = false;
    const payload = body();
    try {
      const response = await fetch("/api/progress", { method: "POST", headers: JSON_HEADERS, body: payload, keepalive: keepalive && payload.length < KEEPALIVE_MAX / 3 });
      if (!response.ok) throw new Error(String(response.status));
      options.onSaved?.(true);
    } catch {
      // Left as not saved, so the next change or the closing of the window tries again.
      dirty = true;
      options.onSaved?.(false);
    }
  };
  const changed = (next: LessonState) => {
    state = next;
    if (!saving) return;
    reached();
    dirty = true;
    clearTimeout(timer);
    // One save at a time, in order: a later state never lands before an earlier one.
    timer = setTimeout(() => { sending = sending.then(() => send()); }, SAVE_AFTER_MS);
  };
  const post = async <T>(address: string, payload: string): Promise<T> => {
    const response = await fetch(address, { method: "POST", headers: JSON_HEADERS, body: payload });
    const data: unknown = await response.json().catch(() => null);
    if (response.ok && data) return data as T;
    throw new Error((data as Failure | null)?.error?.kind ?? "failed");
  };

  return {
    key: `${path}#${++sittings}`,
    saving,
    get state() { return state; },
    get finish() { return finish; },
    moved: (step, visited) => { if (step !== state.step || visited.length !== state.visited.length) changed({ ...state, step, visited }); },
    record: (id, answer) => changed({ ...state, answers: { ...state.answers, [id]: answer } }),
    asked: (entry) => changed({ ...state, asked: [...state.asked, entry].slice(-200) }),
    recalled: (text) => changed({ ...state, recalls: [...(state.recalls ?? []), { at: new Date().toISOString(), step: state.step, text: text.slice(0, 4000) }].slice(-30) }),
    async finishLesson() {
      if (finish) return finish;
      clearTimeout(timer);
      await sending;
      // Finishing saves the state it is given, so nothing waits behind it.
      dirty = false;
      finish = await post<Finish>("/api/finish", body());
      reached();
      return finish;
    },
    async restart() {
      clearTimeout(timer);
      dirty = false;
      await sending;
      await post("/api/restart", JSON.stringify({ lesson: path }));
    },
    flush() {
      clearTimeout(timer);
      void send(true);
    },
  };
}
