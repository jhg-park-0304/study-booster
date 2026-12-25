/**
 * Finishing a lesson: the study record, the review cards and the concept's status in the map.
 *
 * A lesson of a book writes all three into the study folder. An example lesson, or one that covers only some
 * stages, is only marked finished. Finishing twice does the work once.
 */
import { basename } from "node:path";
import { writeRecord, type Record as TutorRecord } from "../engine/record.ts";
import { firstTries, isAnswered, isQuestionBlock, type Finish, type LessonState, type ProgressFile } from "../lesson/progress.ts";
import type { Lesson } from "../lesson/schema.ts";
import { loadMap, MapError, setStatus, statusOf } from "../map/store.ts";
import { addCards, loadCards, saveCards, storeFile, today } from "../review/cards.ts";
import type { Places } from "./lessons.ts";
import { writeProgress } from "./progress.ts";
import { writeSession } from "./record.ts";
import { learnerTexts, transcriptOf } from "./transcript.ts";

/**
 * What still stands in the way of finishing: the last screen not reached, or a question without an answer on a
 * screen the learner has been to. A lesson opened part-way (the earlier stages were done with the tutor skills)
 * is finished from where it was opened, so screens never visited do not count.
 */
export function unanswered(lesson: Lesson, state: LessonState): string[] {
  const visited = new Set(state.visited);
  if (!visited.has(lesson.steps.at(-1)!.id)) return ["the last screen"];
  return lesson.steps.filter((s) => visited.has(s.id)).flatMap((s) => s.blocks.filter(isQuestionBlock)).filter((q) => !isAnswered(state.answers[q.id])).map((q) => q.id);
}

export async function finishLesson(places: Places, path: string, lesson: Lesson, state: LessonState, saved: ProgressFile | null, options: { tutor: boolean; signal?: AbortSignal }): Promise<Finish> {
  if (saved?.finish) return saved.finish;
  const { right, total, missed } = firstTries(lesson, state.answers);
  const base = { at: new Date().toISOString(), firstTry: { right, total, missed } };
  if (!path.startsWith("books/") || lesson.meta.partial) {
    const finish: Finish = { ...base, cards: [], firstDue: null, record: null, map: "none" };
    writeProgress(places, path, state, { finish });
    return finish;
  }

  const { book, concept } = lesson.meta;
  const day = today();
  // The slow part first, and it may fail: then the record holds the plain results and the lesson still finishes.
  let tutor: TutorRecord | null = null;
  if (options.tutor) {
    try { tutor = await writeRecord({ transcript: transcriptOf(lesson, state), learnerTexts: learnerTexts(state), signal: options.signal }); }
    catch (e) { if (options.signal?.aborted) throw e; console.error(`record for ${path}: ${(e as Error).message}`); }
  }

  // The lesson's own cards, then the tutor's for what this learner got wrong. A card already there is not added again.
  const store = storeFile(places.studyHome);
  const cards = loadCards(store);
  const have = new Set(cards.filter((c) => c.book === book && c.concept === concept).map((c) => c.q));
  const fresh = [...lesson.cards, ...(tutor?.cards ?? [])].filter((c) => !have.has(c.q) && have.add(c.q)).map((c) => ({ book, concept, type: c.type, q: c.q, a: c.a }));
  const { added, firstDue } = addCards(cards, fresh, day);
  if (added.length) saveCards(store, cards);

  const file = writeSession(places, lesson, state, tutor, day, saved?.startedAt ?? base.at);

  let map: Finish["map"] = "not-in-map";
  try {
    const current = statusOf(loadMap(places.studyHome, book).map, concept);
    if (current?.studied) {
      if (current.status?.state === "done") map = "already-done";
      else { setStatus(places.studyHome, book, concept, { state: "done", date: day }); map = "done"; }
    }
  } catch (e) { if (!(e instanceof MapError)) throw e; console.error(`map for ${path}: ${e.message}`); }

  const finish: Finish = { ...base, cards: added, firstDue: added.length ? firstDue : null, record: { file: basename(file), by: tutor ? "tutor" : "plain" }, map };
  writeProgress(places, path, state, { finish });
  return finish;
}

/** While a lesson is under way, the map says how far the concept has got. It only moves forward. */
export function noteStage(places: Places, path: string, lesson: Lesson, state: LessonState): void {
  if (!path.startsWith("books/") || !Object.keys(state.answers).length) return;
  const stage = lesson.steps.find((s) => s.id === state.step)?.stage;
  if (stage === undefined) return;
  try {
    const current = statusOf(loadMap(places.studyHome, lesson.meta.book).map, lesson.meta.concept);
    if (!current?.studied || current.status?.state === "done") return;
    if (current.status?.state === "doing" && current.status.stage >= stage) return;
    setStatus(places.studyHome, lesson.meta.book, lesson.meta.concept, { state: "doing", stage });
  } catch (e) { if (!(e instanceof MapError)) throw e; }
}
