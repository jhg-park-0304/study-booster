/**
 * The study record of a concept, books/<book>/concepts/<slug>.md in the study folder: what happened in the
 * sessions on it. A finished lesson adds to it. A record that is already there (from an earlier session, in the
 * app or with the tutor skills) is never rewritten: the new session is added below it.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Record as TutorRecord } from "../engine/record.ts";
import { firstTries, type Answer, type LessonState } from "../lesson/progress.ts";
import type { Block, Lesson } from "../lesson/schema.ts";
import type { Places } from "./lessons.ts";
import { stages } from "./screen.ts";
import { tr } from "../lang.ts";

export const recordPath = (places: Places, book: string, concept: string) => join(places.studyHome, "books", book, "concepts", `${concept}.md`);

/** A concept's record as the screen shows it: the days of its sessions, and the text without its header and title line. */
export type RecordText = { sessions: string[]; text: string };
export function readRecord(places: Places, book: string, concept: string): RecordText | null {
  const file = recordPath(places, book, concept);
  if (!existsSync(file)) return null;
  const whole = readFileSync(file, "utf8");
  const head = /^---\n([\s\S]*?)\n---\n/.exec(whole);
  const sessions = /^sessions:\s*\[(.*)\]\s*$/m.exec(head?.[1] ?? "")?.[1]?.split(",").map((d) => d.trim()).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) ?? [];
  const text = whole.slice(head?.[0].length ?? 0).replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*# .*\n/, "").trim();
  return { sessions, text };
}

type Question = Extract<Block, { type: "choice" | "numeric" | "predict" | "free" }>;
const short = (text: string, max = 70) => { const flat = text.replace(/\s+/g, " ").replace(/\*\*|`/g, ""); return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat; };

/** One question's outcome in a line, from the answers alone. */
function outcome(block: Question, answer: Answer | undefined, result: string): string {
  if (!answer) return tr("답하지 않음", "not answered");
  if (block.type === "choice" && answer.type === "choice") {
    const label = (pick: number) => (block.options[pick] ? `"${short(block.options[pick]!.label, 40)}"` : tr("모르겠다", "I don't know"));
    if (result === "open") return tr(`${label(answer.picks[0]!)}를 골랐다 (정답이 없는 질문)`, `chose ${label(answer.picks[0]!)} (a question with no right answer)`);
    if (result === "right") return tr("첫 시도에 맞음", "right on the first try");
    return tr(`첫 시도에 ${label(answer.picks[0]!)}를 골라 틀림`, `wrong on the first try, chose ${label(answer.picks[0]!)}`) + (answer.picks.length > 1 ? tr(", 그 뒤 ", ", then ") + answer.picks.slice(1).map(label).join(" → ") : "");
  }
  if (block.type === "numeric" && answer.type === "numeric") {
    if (result === "right") return tr("첫 계산에 모두 맞음", "all right on the first calculation");
    if (!answer.attempts.length) return tr("모르겠음", "I don't know");
    return `${tr("첫 계산에 틀림", "wrong on the first calculation")} (${block.fields.map((f, i) => `${short(f.label, 24)}: ${answer.attempts[0]![i] || tr("빈 칸", "blank")}`).join(", ")}), ${tr(`확인 ${answer.attempts.length}번`, `checked ${answer.attempts.length} time${answer.attempts.length === 1 ? "" : "s"}`)}${answer.gaveUp ? tr(", 모르겠음으로 넘어감", ", moved on with \"I don't know\"") : ""}`;
  }
  if (block.type === "predict" && answer.type === "predict") return answer.guess === null ? tr("예측하지 않음 (모르겠음)", "no prediction (I don't know)") : tr(`예측 ${answer.guess}${block.unit}, 실제 ${block.answer}${block.unit}`, `predicted ${answer.guess}${block.unit}, actual ${block.answer}${block.unit}`);
  if (block.type === "free" && answer.type === "free") {
    const names = tr({ correct: "맞음", partial: "일부만 맞음", wrong: "틀림", unknown: "답하지 못함" }, { correct: "right", partial: "partly right", wrong: "wrong", unknown: "could not answer" });
    if (!answer.tries.length) return answer.end === "self" ? tr("튜터 없이 스스로 확인", "checked by the learner, without the tutor") : tr("모르겠음", "I don't know");
    const last = answer.tries.at(-1)!;
    const end = answer.end === "gaveUp" ? tr("모르겠음으로 넘어감", "moved on with \"I don't know\"") : last.verdict === "correct" ? (answer.tries.length === 1 ? "" : tr(`${answer.tries.length}번째에 맞음`, `right on try ${answer.tries.length}`)) : answer.tries.some((t) => t.move === "explain") ? tr("설명을 듣고도 맞지 않은 채 넘어감", "moved on still not right, after an explanation") : tr("맞지 않은 채 넘어감", "moved on still not right");
    return [tr(`첫 시도 ${names[answer.tries[0]!.verdict]}`, `first try ${names[answer.tries[0]!.verdict]}`), end].filter(Boolean).join(", ");
  }
  return tr("답하지 않음", "not answered");
}

const nothingWritten = () => tr("글로 쓴 답이 없다.", "No written answers.");
const bullets = (items: string[], none = tr("없음", "None")) => (items.length ? items.map((i) => `- ${i}`).join("\n") : none);

/**
 * The sections for one session, as markdown. `depth` is the heading level of the sections.
 * Without the tutor's record only the plain results are written, and the session says so.
 */
export function sessionSections(lesson: Lesson, state: LessonState, tutor: TutorRecord | null, depth: 2 | 3): string {
  const h = "#".repeat(depth);
  const visited = new Set(state.visited);
  const { all: every, right, total } = firstTries(lesson, state.answers);
  // Screens that were not part of this session (the lesson was opened part-way) are left out.
  const all = every.filter((q) => visited.has(q.step.id));
  const results = all.map((q) => `- (${tr(`${q.step.stage}단계`, `stage ${q.step.stage},`)} ${stages()[q.step.stage]}) ${short(q.block.prompt)}: ${outcome(q.block, q.answer, q.result)}`).join("\n");
  const written = Object.values(state.answers).flatMap((a) => (a.type === "free" ? a.tries.slice(0, 1).map((t) => t.answer) : []));
  const parts = tutor ? [
    `${h} ${tr("학습자의 말로 한 요약", "Summary in the learner's words")}\n\n${tutor.summary.length ? tutor.summary.map((q) => `> ${q.replace(/\n/g, "\n> ")}`).join("\n\n") : nothingWritten()}`,
    `${h} ${tr("통한 설명과 안 통한 설명", "Explanations that worked and that did not")}\n\n${bullets([...tutor.worked.map((w) => `${tr("통함", "Worked")}: ${w}`), ...tutor.notWorked.map((w) => `${tr("안 통함", "Did not work")}: ${w}`)])}`,
    `${h} ${tr("틀렸던 지점", "Where it went wrong")}\n\n${bullets(tutor.mistakes.map((m) => `**${m.title.replace(/\.$/, "")}.** ${m.detail}`))}`,
    `${h} ${tr("내 시스템에 대입", "In my system")}\n\n${bullets(tutor.ownSystem)}`,
    `${h} ${tr("열린 질문", "Open questions")}\n\n${bullets(tutor.openQuestions)}`,
  ] : [
    tr("튜터 없이 마무리해서 해석은 없고 결과만 적는다.", "Finished without the tutor, so only the results are written, with no reading of them."),
    `${h} ${tr("학습자가 쓴 답 (첫 시도, 다듬지 않음)", "What the learner wrote (first tries, as written)")}\n\n${written.length ? written.map((q) => `> ${q.replace(/\n/g, "\n> ")}`).join("\n\n") : nothingWritten()}`,
    ...(state.asked.length ? [`${h} ${tr("튜터에게 물은 것", "Asked of the tutor")}\n\n${bullets(state.asked.map((a) => short(a.question, 200)))}`] : []),
  ];
  const from = all.length < every.length ? tr(` 이 수업은 ${all[0]?.step.stage ?? 0}단계부터 진행했다.`, ` This lesson was taken from stage ${all[0]?.step.stage ?? 0}.`) : "";
  parts.push(`${h} ${tr("질문별 결과", "Results by question")}\n\n${tr(`정답이 있는 질문 ${total}개 중 ${right}개를 첫 시도에 맞혔다.`, `Of ${total} question${total === 1 ? "" : "s"} with a right answer, ${right} ${right === 1 ? "was" : "were"} right on the first try.`)}${from}\n\n${results}`);
  return parts.join("\n\n");
}

/**
 * Writes the session into the concept's record and returns the file. `mark` names the session; a record that
 * already holds it is left as it is, so finishing twice writes once.
 */
export function writeSession(places: Places, lesson: Lesson, state: LessonState, tutor: TutorRecord | null, day: string, mark: string): string {
  const file = recordPath(places, lesson.meta.book, lesson.meta.concept);
  const marker = `<!-- app-session ${mark} -->`;
  let text: string;
  if (!existsSync(file)) {
    const chapter = parseInt(lesson.meta.chapter ?? "", 10);
    text = [
      "---", `book: ${lesson.meta.book}`, ...(Number.isNaN(chapter) ? [] : [`chapter: ${chapter}`]), `concept: ${lesson.meta.concept}`, `depth: ${lesson.meta.depth}`, `sessions: [${day}]`, "---",
      "", `# ${lesson.meta.title}`, "", marker, "", sessionSections(lesson, state, tutor, 2), "",
    ].join("\n");
  } else {
    const before = readFileSync(file, "utf8");
    if (before.includes(marker)) return file;
    // In the header: the day joins the list of sessions, and a note that the concept is under way no longer holds.
    const head = /^---\n([\s\S]*?)\n---\n/.exec(before);
    let updated = before;
    if (head) {
      const lines = head[1]!.split("\n").filter((l) => !/^status:/.test(l)).map((l) => {
        const sessions = /^sessions:\s*\[(.*)\]\s*$/.exec(l);
        return sessions && !sessions[1]!.includes(day) ? `sessions: [${[sessions[1]!.trim(), day].filter(Boolean).join(", ")}]` : l;
      });
      updated = `---\n${lines.join("\n")}\n---\n${before.slice(head[0].length)}`;
    }
    text = `${updated.trimEnd()}\n\n## ${tr("앱 수업", "Lesson in the app")} (${day})\n\n${marker}\n\n${sessionSections(lesson, state, tutor, 3)}\n`;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
  return file;
}
