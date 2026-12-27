/**
 * "I already know this", on a concept that has not been started: the tutor asks two or three short questions,
 * marks the answers, and says whether the depth can come down. Lowering it is the learner's decision.
 */
import { useEffect, useRef, useState } from "react";
import { Waiting } from "../../app/Page.tsx";
import { DEPTH } from "../../app/text.ts";
import { tr } from "../../lang.ts";
import { TutorReply } from "../../lesson/view/questions.tsx";
import { post } from "../../tutor/client.ts";
import type { KnownOutcome } from "../../tutor/protocol.ts";
import type { Concept, Depth } from "../schema.ts";

const K = {
  asking: tr("질문을 만드는 중입니다", "Writing the questions"),
  grading: tr("답을 읽는 중입니다", "Reading your answers"),
  lead: tr("아는 만큼만 한두 문장으로 답해 보세요. 모르는 질문은 비워 두면 됩니다.", "Answer in a sentence or two, with as much as you know. Leave blank any question you cannot answer."),
  submit: tr("확인", "Check"),
  close: tr("닫기", "Close"),
  keep: tr("그대로 두기", "Keep as it is"),
  retry: tr("다시 시도", "Try again"),
  askFailed: tr("질문을 만들지 못했습니다.", "Could not write the questions."),
  gradeFailed: tr("답을 읽지 못했습니다. 쓴 답은 그대로 있습니다.", "Could not read your answers. What you wrote is still here."),
  blank: tr("(비워 둠)", "(left blank)"),
  all: (total: number, to: Depth) => tr(`${total}개를 모두 맞혔습니다. 이 개념은 ${toDepth(to)} 낮춰도 되겠습니다.`, `You got ${total === 1 ? "the question" : `all ${total}`} right. This concept can be lowered to “${DEPTH[to]}”.`),
  some: (right: number, total: number) => tr(`${total}개 중 ${right}개를 맞혔습니다. 깊이는 그대로 두는 것을 권합니다.`, `You got ${right} of ${total} right. It is better to keep the depth as it is.`),
  lower: (to: Depth) => tr(`${toDepth(to)} 낮추기`, `Lower to “${DEPTH[to]}”`),
};
/** "‘가볍게’로", "‘건너뜀’으로": the particle follows the last sound of the name. */
function toDepth(to: Depth): string {
  const last = DEPTH[to].charCodeAt(DEPTH[to].length - 1) - 0xac00;
  const closed = last >= 0 && last <= 11171 && last % 28 !== 0 && last % 28 !== 8;
  return `‘${DEPTH[to]}’${closed ? "으로" : "로"}`;
}

type Props = { book: string; concept: Concept; busy: boolean; onDepth: (depth: Depth) => void; onClose: () => void };

export function Known({ book, concept, busy, onDepth, onClose }: Props) {
  const [questions, setQuestions] = useState<string[] | null>(null);
  const [answers, setAnswers] = useState<string[]>([]);
  const [state, setState] = useState<"asking" | "writing" | "grading" | "done" | "ask-failed" | "grade-failed">("asking");
  const [outcome, setOutcome] = useState<KnownOutcome | null>(null);
  const [round, setRound] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    const control = new AbortController();
    stop.current = control;
    setState("asking");
    post<{ questions: string[] }>("/api/known/ask", { book, concept: concept.slug }, control.signal).then(
      (got) => { setQuestions(got.questions); setAnswers(got.questions.map(() => "")); setState("writing"); },
      () => { if (!control.signal.aborted) setState("ask-failed"); },
    );
    return () => control.abort();
  }, [book, concept.slug, round]);
  useEffect(() => { root.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  useEffect(() => { if (state === "writing" && outcome === null) root.current?.querySelector("textarea")?.focus({ preventScroll: true }); }, [state]);

  const submit = () => {
    const control = new AbortController();
    stop.current?.abort();
    stop.current = control;
    setState("grading");
    post<KnownOutcome>("/api/known/answer", { book, concept: concept.slug, answers }, control.signal).then(
      (got) => { setOutcome(got); setState("done"); },
      () => { if (!control.signal.aborted) setState("grade-failed"); },
    );
  };
  const close = () => { stop.current?.abort(); onClose(); };
  const lower: Depth = concept.depth === "deep" ? "skim" : "skip";

  return (
    <div className="known" ref={root}>
      {state === "asking" && <><Waiting>{K.asking}</Waiting><div className="row"><button type="button" className="btn ghost small" onClick={close}>{K.close}</button></div></>}
      {state === "ask-failed" && (
        <div className="row">
          <span className="formfail" role="alert">{K.askFailed}</span>
          <button type="button" className="btn small" onClick={() => setRound((n) => n + 1)}>{K.retry}</button>
          <button type="button" className="btn ghost small" onClick={close}>{K.close}</button>
        </div>
      )}
      {questions && state !== "asking" && state !== "ask-failed" && (
        <>
          {!outcome && <p className="small">{K.lead}</p>}
          {questions.map((question, i) => (
            <div className="kq" key={i}>
              <label htmlFor={`known-${concept.slug}-${i}`}>{question}</label>
              {outcome
                ? <><p className="mine">{answers[i]!.trim() || K.blank}</p><TutorReply result={outcome.results[i]!} /></>
                : <textarea id={`known-${concept.slug}-${i}`} className="answerbox" rows={2} maxLength={2000} value={answers[i]} readOnly={state === "grading"}
                    onChange={(e) => setAnswers((all) => all.map((a, k) => (k === i ? e.target.value : a)))} />}
            </div>
          ))}
          {state === "grading" && <Waiting>{K.grading}</Waiting>}
          {state === "grade-failed" && <p className="formfail" role="alert">{K.gradeFailed}</p>}
          {outcome ? (
            <>
              <p className="ksum" role="status">{outcome.right === outcome.total ? K.all(outcome.total, lower) : K.some(outcome.right, outcome.total)}</p>
              <div className="row">
                {outcome.right === outcome.total && <button type="button" className="btn pri small" disabled={busy} onClick={() => onDepth(lower)}>{K.lower(lower)}</button>}
                <button type="button" className={outcome.right === outcome.total ? "btn ghost small" : "btn small"} onClick={close}>{outcome.right === outcome.total ? K.keep : K.close}</button>
              </div>
            </>
          ) : (
            <div className="row">
              <button type="button" className="btn pri small" disabled={state === "grading"} onClick={submit}>{state === "grade-failed" ? K.retry : K.submit}</button>
              <button type="button" className="btn ghost small" onClick={close}>{K.close}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
