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
import { STAGES } from "./screen.ts";

export const recordPath = (places: Places, book: string, concept: string) => join(places.studyHome, "books", book, "concepts", `${concept}.md`);

type Question = Extract<Block, { type: "choice" | "numeric" | "predict" | "free" }>;
const short = (text: string, max = 70) => { const flat = text.replace(/\s+/g, " ").replace(/\*\*|`/g, ""); return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat; };

/** One question's outcome in a line, from the answers alone. */
function outcome(block: Question, answer: Answer | undefined, result: string): string {
  if (!answer) return "답하지 않음";
  if (block.type === "choice" && answer.type === "choice") {
    const label = (pick: number) => (block.options[pick] ? `"${short(block.options[pick]!.label, 40)}"` : "모르겠다");
    if (result === "open") return `${label(answer.picks[0]!)}를 골랐다 (정답이 없는 질문)`;
    if (result === "right") return "첫 시도에 맞음";
    return `첫 시도에 ${label(answer.picks[0]!)}를 골라 틀림${answer.picks.length > 1 ? `, 그 뒤 ${answer.picks.slice(1).map(label).join(" → ")}` : ""}`;
  }
  if (block.type === "numeric" && answer.type === "numeric") {
    if (result === "right") return "첫 계산에 모두 맞음";
    if (!answer.attempts.length) return "모르겠음";
    return `첫 계산에 틀림 (${block.fields.map((f, i) => `${short(f.label, 24)}: ${answer.attempts[0]![i] || "빈 칸"}`).join(", ")}), 확인 ${answer.attempts.length}번${answer.gaveUp ? ", 모르겠음으로 넘어감" : ""}`;
  }
  if (block.type === "predict" && answer.type === "predict") return answer.guess === null ? "예측하지 않음 (모르겠음)" : `예측 ${answer.guess}${block.unit}, 실제 ${block.answer}${block.unit}`;
  if (block.type === "free" && answer.type === "free") {
    const names = { correct: "맞음", partial: "일부만 맞음", wrong: "틀림", unknown: "답하지 못함" };
    if (!answer.tries.length) return answer.end === "self" ? "튜터 없이 스스로 확인" : "모르겠음";
    const last = answer.tries.at(-1)!;
    const end = answer.end === "gaveUp" ? "모르겠음으로 넘어감" : last.verdict === "correct" ? (answer.tries.length === 1 ? "" : `${answer.tries.length}번째에 맞음`) : answer.tries.some((t) => t.move === "explain") ? "설명을 듣고도 맞지 않은 채 넘어감" : "맞지 않은 채 넘어감";
    return [`첫 시도 ${names[answer.tries[0]!.verdict]}`, end].filter(Boolean).join(", ");
  }
  return "답하지 않음";
}

const bullets = (items: string[], none = "없음") => (items.length ? items.map((i) => `- ${i}`).join("\n") : none);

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
  const results = all.map((q) => `- (${q.step.stage}단계 ${STAGES[q.step.stage]}) ${short(q.block.prompt)}: ${outcome(q.block, q.answer, q.result)}`).join("\n");
  const written = Object.values(state.answers).flatMap((a) => (a.type === "free" ? a.tries.slice(0, 1).map((t) => t.answer) : []));
  const parts = tutor ? [
    `${h} 학습자의 말로 한 요약\n\n${tutor.summary.length ? tutor.summary.map((q) => `> ${q.replace(/\n/g, "\n> ")}`).join("\n\n") : "글로 쓴 답이 없다."}`,
    `${h} 통한 설명과 안 통한 설명\n\n${bullets([...tutor.worked.map((w) => `통함: ${w}`), ...tutor.notWorked.map((w) => `안 통함: ${w}`)])}`,
    `${h} 틀렸던 지점\n\n${bullets(tutor.mistakes.map((m) => `**${m.title.replace(/\.$/, "")}.** ${m.detail}`))}`,
    `${h} 내 시스템에 대입\n\n${bullets(tutor.ownSystem)}`,
    `${h} 열린 질문\n\n${bullets(tutor.openQuestions)}`,
  ] : [
    `튜터 없이 마무리해서 해석은 없고 결과만 적는다.`,
    `${h} 학습자가 쓴 답 (첫 시도, 다듬지 않음)\n\n${written.length ? written.map((q) => `> ${q.replace(/\n/g, "\n> ")}`).join("\n\n") : "글로 쓴 답이 없다."}`,
    ...(state.asked.length ? [`${h} 튜터에게 물은 것\n\n${bullets(state.asked.map((a) => short(a.question, 200)))}`] : []),
  ];
  const from = all.length < every.length ? ` 이 수업은 ${all[0]?.step.stage ?? 0}단계부터 진행했다.` : "";
  parts.push(`${h} 질문별 결과\n\n정답이 있는 질문 ${total}개 중 ${right}개를 첫 시도에 맞혔다.${from}\n\n${results}`);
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
    text = `${updated.trimEnd()}\n\n## 앱 수업 (${day})\n\n${marker}\n\n${sessionSections(lesson, state, tutor, 3)}\n`;
  }
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
  return file;
}
