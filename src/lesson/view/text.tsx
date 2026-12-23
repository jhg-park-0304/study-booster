import { createContext, useContext, type ReactNode } from "react";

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
  noLiveTutor: "실시간 평가는 아직 연결되지 않았습니다. 아래 기준으로 스스로 확인해 보세요.",
  modelAnswer: "모범 답",
  replay: "다시 재생",
  xAxis: "가로",
  yAxis: "세로",
  sandboxStopped: "이 시뮬레이션은 불러오지 못했거나 중단되었습니다.",
  prev: "이전",
  next: "다음",
  answerFirst: "질문에 답하면 다음으로 넘어갈 수 있습니다.",
  lastScreen: "마지막 화면입니다.",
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
export const StepContext = createContext<{ answered: ReadonlySet<string>; answer: (id: string) => void; show: (id: string) => void; revealAll: boolean }>({
  answered: new Set(),
  answer: () => {},
  show: () => {},
  revealAll: false,
});
export const useStep = () => useContext(StepContext);
