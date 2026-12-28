import { createContext, useContext, type ReactNode } from "react";
import type { Tutor } from "../../tutor/protocol.ts";
import type { Answer } from "../progress.ts";
import { tr } from "../../lang.ts";

/** Wording the screen supplies. Lessons never contain these. */
export const S = {
  stages: [tr("예측 질문", "Prediction"), "Big Picture", "Core Concepts", "Technical Depth", tr("내 시스템에 대입", "In My System"), "Trade-offs", tr("오해 점검", "Misconceptions"), "Active Recall", tr("응용문제", "Application")],
  idk: tr("모르겠다", "I don't know"),
  idkButton: tr("모르겠음", "I don't know"),
  check: tr("확인", "Check"),
  hint: tr("힌트", "Hint"),
  submitGuess: tr("예측 제출", "Submit prediction"),
  submit: tr("제출", "Submit"),
  myGuess: tr("내 예측", "Your prediction"),
  empty: tr("비어 있습니다.", "Empty."),
  right: tr("맞습니다.", "Correct."),
  wrong: tr("아닙니다.", "Not correct."),
  tryAgain: tr("다시 보세요.", "Look again."),
  uncertain: tr("불확실", "Uncertain"),
  locked: tr("답을 확인하면 움직일 수 있습니다.", "You can move this once you have checked your answer."),
  answerChoices: tr("답 선택", "Answer choices"),
  noLiveTutor: tr("지금은 튜터가 답을 읽을 수 없습니다. 아래 기준으로 스스로 확인해 보세요.", "The tutor can't read your answer right now. Check it yourself against the rubric below."),
  modelAnswer: tr("모범 답", "Model answer"),
  myAnswer: tr("내 답", "Your answer"),
  tutorReading: tr("튜터가 답을 읽고 있습니다", "The tutor is reading your answer"),
  tutorFailed: tr("답은 그대로 남아 있습니다. 다시 보내거나, 기준을 보고 스스로 확인할 수 있습니다.", "Your answer is still here. You can send it again, or check it yourself against the rubric."),
  retry: tr("다시 보내기", "Send again"),
  selfCheck: tr("스스로 확인", "Check it yourself"),
  selfCheckIntro: tr("아래 기준으로 스스로 확인해 보세요.", "Check your answer yourself against the rubric below."),
  continueAnswer: tr("이어서 답해 보세요", "Continue your answer"),
  partial: tr("일부만 맞습니다", "Partly correct"),
  notRight: tr("아직 아닙니다", "Not yet"),
  rubric: tr("채점 기준", "Rubric"),
  marks: { yes: tr("있음", "Covered"), partly: tr("일부", "Partly"), no: tr("빠짐", "Missing") },
  submitKey: "⌘↩",
  replay: tr("다시 재생", "Replay"),
  xAxis: tr("가로", "Horizontal"),
  yAxis: tr("세로", "Vertical"),
  sandboxStopped: tr("이 시뮬레이션은 불러오지 못했거나 중단되었습니다.", "This simulation could not be loaded or was stopped."),
  prev: tr("이전", "Back"),
  next: tr("다음", "Next"),
  answerFirst: tr("질문에 답하면 다음으로 넘어갈 수 있습니다.", "Answer the question to move on."),
  lastScreen: tr("마지막 화면입니다.", "This is the last screen."),
  finish: tr("마무리", "Finish"),
  finishing: tr("마무리하는 중", "Finishing"),
  finishNote: tr("마무리하면 학습 기록과 복습 카드를 남깁니다.", "Finishing saves a study record and review cards."),
  finishingNote: tr("튜터가 학습 기록을 정리하고 있습니다. 십여 초 걸립니다.", "The tutor is writing the study record. This takes ten seconds or so."),
  finishFailed: tr("마무리하지 못했습니다. 다시 눌러 주세요.", "Could not finish. Press the button again."),
  finishUnreachable: tr("앱의 서버에 닿지 않아 마무리하지 못했습니다.", "Could not finish: the app's server could not be reached."),
  seeResult: tr("결과 보기", "See result"),
  segmentEnd: tr("여기까지가 한 구간입니다. 멈춰도 다음에 이 자리에서 이어집니다.", "This is the end of one part. If you stop here, you will pick up from this spot next time."),
  flag: {
    open: tr("이 설명이 이상합니다", "This explanation seems off"),
    ask: tr("어디가 이상한지 적어 주세요. 적지 않고 표시만 남겨도 됩니다.", "Write what seems off. You can also flag it without writing anything."),
    placeholder: tr("예: 이 수치가 책과 다릅니다 / 설명이 앞 화면과 맞지 않습니다", "e.g. This number differs from the book / The explanation doesn't match the previous screen"),
    send: tr("남기기", "Flag"),
    cancel: tr("취소", "Cancel"),
    sent: tr("남겼습니다. 이 수업을 고치고 튜터 지침을 다듬을 때 봅니다.", "Flagged. It will be read when this lesson is fixed and the tutor's instructions are refined."),
    failed: tr("남기지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.", "Could not flag it. Check that the app's server is running."),
  },
  recall: {
    eyebrow: tr("이어서 하기", "Continue"),
    title: tr("지난번에 어디까지 했나요?", "Where did you get to last time?"),
    ask: tr("보기 전에 한두 문장으로 떠올려 적어 보세요. 다시 떠올리는 것 자체가 복습입니다.", "Before you look, write what you remember in a sentence or two. Recalling it is itself review."),
    placeholder: tr("기억나는 대로. 정확하지 않아도 됩니다", "Whatever you remember. It doesn't have to be exact"),
    check: tr("확인", "Check"),
    skip: tr("건너뛰기", "Skip"),
    mine: tr("내가 떠올린 것", "What you recalled"),
    seen: tr("지난번에 본 화면", "Screens you saw last time"),
    stopped: tr("멈춘 곳", "Where you stopped"),
    compare: tr("떠올린 것과 비교해 보세요. 빠진 것이 있으면 이전 화면으로 돌아가 볼 수 있습니다.", "Compare these with what you recalled. If something is missing, you can go back to the earlier screens."),
    go: tr("이어서 하기", "Continue"),
    away: (days: number) => (days >= 1 ? tr(`${days}일 전에 멈췄습니다.`, `You stopped ${days} day${days === 1 ? "" : "s"} ago.`) : tr("몇 시간 전에 멈췄습니다.", "You stopped a few hours ago.")),
  },
  leave: tr("오늘로", "Back to Today"),
  result: {
    eyebrow: tr("마무리", "Wrap-up"),
    title: tr("수업을 마쳤습니다", "You finished the lesson"),
    firstTry: tr("정답이 있는 질문을 첫 시도에 맞힌 수입니다.", "Questions with a right answer that you got on the first try."),
    nothingGraded: tr("이 수업에서 채점한 질문은 없습니다.", "No questions were graded in this lesson."),
    cards: tr("복습 카드", "Review cards"),
    cardsMade: (n: number, due: string | null) => tr(`${n}장을 만들었습니다.${due ? ` 첫 복습은 ${due}입니다.` : ""}`, `Made ${n} card${n === 1 ? "" : "s"}.${due ? ` The first review is on ${due}.` : ""}`),
    cardsNone: tr("새로 만든 카드가 없습니다. 이 개념의 카드가 이미 있습니다.", "No new cards were made. This concept already has cards."),
    record: tr("학습 기록", "Study record"),
    recordSee: tr("기록 보기", "See the record"),
    recordTutor: tr("튜터가 이번 수업을 정리해 적었습니다.", "The tutor wrote up this lesson."),
    recordPlain: tr("질문별 결과만 적었습니다. 튜터의 정리는 받지 못했습니다.", "Only the result of each question was recorded. The tutor's write-up did not arrive."),
    map: tr("개념 지도", "Concept map"),
    maps: {
      done: tr("이 개념을 마친 것으로 표시했습니다.", "This concept was marked as done."),
      "already-done": tr("이미 마친 것으로 표시되어 있습니다.", "It was already marked as done."),
      "not-in-map": tr("지도에 없는 개념이라 표시하지 않았습니다.", "Not marked, because this concept is not in the map."),
      none: "",
    },
    exampleLesson: tr("예시 수업이라 학습 기록과 복습 카드는 남기지 않습니다.", "This is an example lesson, so no study record or review cards are kept."),
    partialLesson: tr("일부 단계만 담은 수업이라 학습 기록과 복습 카드는 남기지 않습니다.", "This lesson holds only some of the stages, so no study record or review cards are kept."),
    again: tr("다시 볼 질문", "Questions to look at again"),
    againWhy: tr("첫 시도에 맞히지 못한 질문입니다. 누르면 그 화면으로 갑니다.", "Questions you did not get on the first try. Select one to go to its screen."),
    back: tr("수업 다시 보기", "See lesson again"),
    restart: tr("처음부터 다시", "Start over"),
    restartAsk: tr("답한 내용을 지우고 첫 화면부터 시작합니다. 학습 기록과 복습 카드는 그대로 남습니다.", "This clears your answers and starts from the first screen. The study record and review cards stay as they are."),
    restartAskPlain: tr("답한 내용을 지우고 첫 화면부터 시작합니다.", "This clears your answers and starts from the first screen."),
    restartYes: tr("다시 시작", "Start over"),
    restartFailed: tr("다시 시작하지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.", "Could not start over. Check that the app's server is running."),
    cancel: tr("취소", "Cancel"),
  },
  fillAll: tr("빈 칸을 채우고 다시 확인하세요. 모르면 ‘모르겠음’을 누르면 됩니다.", "Fill in the empty fields and check again. If you don't know, press ‘I don't know’."),
  deep: tr("깊게", "Deep"),
  skim: tr("가볍게", "Light"),
  scenario: tr("상황", "Scenario"),
  stage: tr("도식", "Figure"),
  kinds: { choice: tr("질문", "Question"), numeric: tr("계산", "Calculation"), predict: tr("예측", "Prediction"), free: tr("직접 써 보기", "Write it yourself") },
} as const;

export const fmt = (n: number) => n.toLocaleString("ko-KR");

/** Renders the two inline marks the spec allows: **bold** and `code`. Everything else is plain text. */
export function Inline({ text }: { text: string }) {
  const parts = text.split(/(\*\*.+?\*\*|`.+?`)/g);
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith("**") && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b>
        : part.startsWith("`") && part.length > 2 ? <code key={i}>{part.slice(1, -1)}</code>
        : part,
      )}
    </>
  );
}

/** Fills {name} placeholders in a readout template. */
export const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

export type Kind = "ok" | "no" | "info";
export const kindOf = (verdict: "correct" | "partial" | "wrong" | "open"): Kind =>
  verdict === "correct" ? "ok" : verdict === "wrong" ? "no" : "info";

const ICONS: Record<Kind, ReactNode> = {
  ok: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" /></svg>,
  no: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>,
  info: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="8" cy="8" r="6" /><path d="M8 7.2v4M8 4.8v.2" /></svg>,
};
const TAGS: Record<Kind, string> = { ok: S.right, no: S.tryAgain, info: "" };

/** The screen prints the verdict ("맞습니다."), so feedback that opens with the same words has them dropped rather than said twice. */
export const sansTag = (kind: Kind, text: string) => (TAGS[kind] && text.startsWith(TAGS[kind]) ? text.slice(TAGS[kind].length).trimStart() || text : text);

/** A boxed response. `label` replaces the verdict tag, e.g. "내 시스템". */
export function Feedback({ kind, label, children }: { kind: Kind; label?: string; children: ReactNode }) {
  return (
    <div className={`fb ${kind}`}>
      {ICONS[kind]}
      <div>
        {label ? <><b>{label}.</b>{" "}</> : TAGS[kind] && <b className="tag">{TAGS[kind]}</b>}
        {children}
      </div>
    </div>
  );
}

export function Legend({ items, extra }: { items?: { tone: "primary" | "accent"; label: string }[]; extra?: string }) {
  if (!items && !extra) return null;
  return (
    <div className="legend">
      {items?.map((item) => <span key={item.label}><i className={item.tone} /><Inline text={item.label} /></span>)}
      {extra && <span>▼ {extra}</span>}
    </div>
  );
}

export function Segmented<T extends string>(props: { label?: string; options: { id: T; label: string }[]; value: T | null; onChange: (id: T) => void; numbered?: boolean }) {
  return (
    <div className="seg" role="group" aria-label={props.label}>
      {props.options.map((o, i) => (
        <button key={o.id} type="button" aria-pressed={props.value === o.id} onClick={() => props.onChange(o.id)}>
          {props.numbered ? `${i + 1} ` : ""}{o.label}
        </button>
      ))}
    </div>
  );
}

/**
 * Which questions on the current screen have been answered; drives `revealAfter`.
 * `show` says a question just put something new on the screen (a hint, a note about empty fields) without
 * being answered, so the screen can bring it into view. `answer` does the same and records the answer.
 */
export const StepContext = createContext<{
  answered: ReadonlySet<string>; answer: (id: string) => void; show: (id: string) => void; revealAll: boolean;
  /** Reads written answers. Without one, a written answer is checked by the learner against the rubric. */
  tutor: Tutor | null;
  /** The answers already given when the lesson was opened, by question. A question starts from its own. */
  saved: Readonly<Record<string, Answer>>;
  /** Keeps what the learner has done at a question, so the lesson can be picked up again and finished. */
  record: (id: string, answer: Answer) => void;
}>({
  answered: new Set(),
  answer: () => {},
  show: () => {},
  revealAll: false,
  tutor: null,
  saved: {},
  record: () => {},
});
export const useStep = () => useContext(StepContext);
