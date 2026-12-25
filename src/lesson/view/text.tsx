import { createContext, useContext, type ReactNode } from "react";
import type { Tutor } from "../../tutor/protocol.ts";
import type { Answer } from "../progress.ts";

/** Wording the screen supplies. Lessons never contain these. */
export const S = {
  stages: ["예측 질문", "Big Picture", "Core Concepts", "Technical Depth", "내 시스템에 대입", "Trade-offs", "오해 점검", "Active Recall", "응용문제"],
  idk: "모르겠다",
  idkButton: "모르겠음",
  check: "확인",
  hint: "힌트",
  submitGuess: "예측 제출",
  submit: "제출",
  myGuess: "내 예측",
  empty: "비어 있습니다.",
  right: "맞습니다.",
  wrong: "아닙니다.",
  tryAgain: "다시 보세요.",
  uncertain: "불확실",
  locked: "답을 확인하면 움직일 수 있습니다.",
  answerChoices: "답 선택",
  noLiveTutor: "지금은 튜터가 답을 읽을 수 없습니다. 아래 기준으로 스스로 확인해 보세요.",
  modelAnswer: "모범 답",
  myAnswer: "내 답",
  tutorReading: "튜터가 답을 읽고 있습니다",
  tutorFailed: "답은 그대로 남아 있습니다. 다시 보내거나, 기준을 보고 스스로 확인할 수 있습니다.",
  retry: "다시 보내기",
  selfCheck: "스스로 확인",
  selfCheckIntro: "아래 기준으로 스스로 확인해 보세요.",
  continueAnswer: "이어서 답해 보세요",
  partial: "일부만 맞습니다",
  notRight: "아직 아닙니다",
  rubric: "채점 기준",
  marks: { yes: "있음", partly: "일부", no: "빠짐" },
  submitKey: "⌘↩",
  replay: "다시 재생",
  xAxis: "가로",
  yAxis: "세로",
  sandboxStopped: "이 시뮬레이션은 불러오지 못했거나 중단되었습니다.",
  prev: "이전",
  next: "다음",
  answerFirst: "질문에 답하면 다음으로 넘어갈 수 있습니다.",
  lastScreen: "마지막 화면입니다.",
  finish: "마무리",
  finishing: "마무리하는 중",
  finishNote: "마무리하면 학습 기록과 복습 카드를 남깁니다.",
  finishingNote: "튜터가 학습 기록을 정리하고 있습니다. 십여 초 걸립니다.",
  finishFailed: "마무리하지 못했습니다. 다시 눌러 주세요.",
  finishUnreachable: "앱의 서버에 닿지 않아 마무리하지 못했습니다.",
  seeResult: "결과 보기",
  segmentEnd: "여기까지가 한 구간입니다. 멈춰도 다음에 이 자리에서 이어집니다.",
  flag: {
    open: "이 설명이 이상합니다",
    ask: "어디가 이상한지 적어 주세요. 적지 않고 표시만 남겨도 됩니다.",
    placeholder: "예: 이 수치가 책과 다릅니다 / 설명이 앞 화면과 맞지 않습니다",
    send: "남기기",
    cancel: "취소",
    sent: "남겼습니다. 이 수업을 고치고 튜터 지침을 다듬을 때 봅니다.",
    failed: "남기지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.",
  },
  recall: {
    eyebrow: "이어서 하기",
    title: "지난번에 어디까지 했나요?",
    ask: "보기 전에 한두 문장으로 떠올려 적어 보세요. 다시 떠올리는 것 자체가 복습입니다.",
    placeholder: "기억나는 대로. 정확하지 않아도 됩니다",
    check: "확인",
    skip: "건너뛰기",
    mine: "내가 떠올린 것",
    seen: "지난번에 본 화면",
    stopped: "멈춘 곳",
    compare: "떠올린 것과 비교해 보세요. 빠진 것이 있으면 이전 화면으로 돌아가 볼 수 있습니다.",
    go: "이어서 하기",
    away: (days: number) => (days >= 1 ? `${days}일 전에 멈췄습니다.` : "몇 시간 전에 멈췄습니다."),
  },
  leave: "오늘로",
  result: {
    eyebrow: "마무리",
    title: "수업을 마쳤습니다",
    firstTry: "정답이 있는 질문을 첫 시도에 맞힌 수입니다.",
    nothingGraded: "이 수업에서 채점한 질문은 없습니다.",
    cards: "복습 카드",
    cardsMade: (n: number, due: string | null) => `${n}장을 만들었습니다.${due ? ` 첫 복습은 ${due}입니다.` : ""}`,
    cardsNone: "새로 만든 카드가 없습니다. 이 개념의 카드가 이미 있습니다.",
    record: "학습 기록",
    recordTutor: "튜터가 이번 수업을 정리해 적었습니다.",
    recordPlain: "질문별 결과만 적었습니다. 튜터의 정리는 받지 못했습니다.",
    map: "개념 지도",
    maps: {
      done: "이 개념을 마친 것으로 표시했습니다.",
      "already-done": "이미 마친 것으로 표시되어 있습니다.",
      "not-in-map": "지도에 없는 개념이라 표시하지 않았습니다.",
      none: "",
    },
    exampleLesson: "예시 수업이라 학습 기록과 복습 카드는 남기지 않습니다.",
    partialLesson: "일부 단계만 담은 수업이라 학습 기록과 복습 카드는 남기지 않습니다.",
    again: "다시 볼 질문",
    againWhy: "첫 시도에 맞히지 못한 질문입니다. 누르면 그 화면으로 갑니다.",
    back: "수업 다시 보기",
    restart: "처음부터 다시",
    restartAsk: "답한 내용을 지우고 첫 화면부터 시작합니다. 학습 기록과 복습 카드는 그대로 남습니다.",
    restartAskPlain: "답한 내용을 지우고 첫 화면부터 시작합니다.",
    restartYes: "다시 시작",
    restartFailed: "다시 시작하지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.",
    cancel: "취소",
  },
  fillAll: "빈 칸을 채우고 다시 확인하세요. 모르면 ‘모르겠음’을 누르면 됩니다.",
  deep: "깊게",
  skim: "가볍게",
  scenario: "상황",
  stage: "도식",
  kinds: { choice: "질문", numeric: "계산", predict: "예측", free: "직접 써 보기" },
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
