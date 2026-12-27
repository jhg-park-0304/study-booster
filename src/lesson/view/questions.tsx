import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Evaluation } from "../../tutor/protocol.ts";
import { numericMark, type AnswerOf } from "../progress.ts";
import { tr } from "../../lang.ts";
import type { Block } from "../schema.ts";
import { Feedback, Inline, S, kindOf, sansTag, useStep, type Kind } from "./text.tsx";

type Of<T extends Block["type"]> = Extract<Block, { type: T }>;

export function Choice({ b }: { b: Of<"choice"> }) {
  const { answer, show, saved, record } = useStep();
  const before = saved[b.id]?.type === "choice" ? (saved[b.id] as AnswerOf<"choice">) : null;
  // Every pick is kept, in order: the first one is what the learner knew.
  const picks = useRef<number[]>(before?.picks ?? []);
  const [picked, setPicked] = useState<number | null>(before?.picks.at(-1) ?? null);
  const [hinted, setHinted] = useState(false);
  // "모르겠다" is always the last option, so a learner who knows nothing still has a way forward.
  const options = [...b.options, { label: S.idk, verdict: "open" as const, feedback: b.giveUp }];
  const chosen = picked === null ? null : options[picked]!;
  return (
    <div className="q">
      <p className="qk" data-chrome>{S.kinds.choice}</p>
      <p className="qt"><Inline text={b.prompt} /></p>
      {b.note && <p className="small"><Inline text={b.note} /></p>}
      <div className="choices" role="group" aria-label={S.answerChoices}>
        {options.map((o, i) => (
          <button key={i} type="button" className={i === b.options.length ? "choice idk" : "choice"} aria-pressed={picked === i}
            data-verdict={picked === i ? o.verdict : undefined}
            onClick={() => { if (picks.current.at(-1) !== i) { picks.current = [...picks.current, i].slice(-40); record(b.id, { type: "choice", picks: picks.current }); } setPicked(i); answer(b.id); }}>
            <span className="key" aria-hidden="true" data-chrome>{i === b.options.length ? "?" : "ABCD"[i]}</span>
            <span><Inline text={o.label} /></span>
          </button>
        ))}
      </div>
      {b.hint && !chosen && <div className="row acts"><button type="button" className="btn ghost" onClick={() => { setHinted(true); show(b.id); }}>{S.hint}</button></div>}
      <div className="fbslot">
        {chosen ? <Feedback kind={kindOf(chosen.verdict)}><Inline text={sansTag(kindOf(chosen.verdict), chosen.feedback)} /></Feedback>
          : hinted && b.hint ? <Feedback kind="info"><Inline text={b.hint} /></Feedback> : null}
      </div>
    </div>
  );
}

export function Numeric({ b }: { b: Of<"numeric"> }) {
  const { answer, show, saved, record } = useStep();
  const uid = useId();
  const before = saved[b.id]?.type === "numeric" ? (saved[b.id] as AnswerOf<"numeric">) : null;
  const kept = useRef<AnswerOf<"numeric">>(before ?? { type: "numeric", values: b.fields.map(() => ""), attempts: [], gaveUp: false });
  const marksOf = (given: string[]) => b.fields.map((f, i) => numericMark(f, given[i] ?? ""));
  const summary = (given: ("empty" | "ok" | "no")[]): { kind: Kind; text: string } =>
    given.every((m) => m === "ok") ? { kind: "ok", text: b.feedback.allCorrect } : { kind: "info", text: b.feedback.otherwise };
  // A question picked up again shows the last check as it stood.
  const lastCheck = before?.attempts.at(-1);
  const [values, setValues] = useState<string[]>(() => before?.values ?? b.fields.map(() => ""));
  const [marks, setMarks] = useState<(null | "empty" | "ok" | "no")[]>(() => (lastCheck ? marksOf(lastCheck) : b.fields.map(() => null)));
  const [message, setMessage] = useState<{ kind: Kind; text: string } | null>(() =>
    before?.gaveUp ? { kind: "info", text: b.giveUp } : lastCheck ? summary(marksOf(lastCheck)) : null);
  const keep = (patch: Partial<AnswerOf<"numeric">>) => { kept.current = { ...kept.current, ...patch }; record(b.id, kept.current); };

  const check = () => {
    const next = marksOf(values);
    setMarks(next);
    // An empty field is not an attempt: nothing is graded as a whole and the screen does not move on.
    if (next.includes("empty")) { setMessage({ kind: "info", text: S.fillAll }); show(b.id); return; }
    setMessage(summary(next));
    keep({ values, attempts: [...kept.current.attempts, values].slice(-40) });
    answer(b.id);
  };

  return (
    <div className="q">
      <p className="qk" data-chrome>{S.kinds.numeric}</p>
      <p className="qt"><Inline text={b.prompt} /></p>
      <div className="fields">
        {b.fields.map((f, i) => (
          <div className="field" key={f.id}>
            <label htmlFor={`${uid}-${f.id}`}><Inline text={f.label} /></label>
            <input id={`${uid}-${f.id}`} inputMode="decimal" autoComplete="off" aria-label={f.unit ? `${f.label} (${f.unit})` : undefined}
              value={values[i]} onChange={(e) => setValues(values.map((v, k) => (k === i ? e.target.value : v)))} />
            {/* Always present so every field has the same cells; the input's own name already carries the unit. */}
            <span className="unit" aria-hidden="true">{f.unit}</span>
            <div className={`mark ${marks[i] === "ok" ? "ok" : marks[i] === "no" ? "no" : ""}`}>
              {marks[i] === "empty" && S.empty}
              {marks[i] === "ok" && <>{S.right} <Inline text={f.explain} /></>}
              {marks[i] === "no" && <>{S.wrong} {f.nudge && <Inline text={f.nudge} />}</>}
            </div>
          </div>
        ))}
      </div>
      <div className="row acts">
        <button type="button" className="btn pri" onClick={check}>{S.check}</button>
        <button type="button" className="btn ghost" onClick={() => { setMessage({ kind: "info", text: b.hint }); show(b.id); }}>{S.hint}</button>
        <button type="button" className="btn ghost" onClick={() => { setMessage({ kind: "info", text: b.giveUp }); keep({ values, gaveUp: true }); answer(b.id); }}>{S.idkButton}</button>
      </div>
      <div className="fbslot">{message && <Feedback kind={message.kind}><Inline text={sansTag(message.kind, message.text)} /></Feedback>}</div>
    </div>
  );
}

export function Predict({ b }: { b: Of<"predict"> }) {
  const { answer, show, saved, record } = useStep();
  const uid = useId();
  const before = saved[b.id]?.type === "predict" ? (saved[b.id] as AnswerOf<"predict">) : null;
  const [guess, setGuess] = useState(b.start ?? (b.min + b.max) / 2);
  // What was submitted: a number, or null for "모르겠음". Undefined until then.
  const [given, setGiven] = useState<number | null | undefined>(before ? before.guess : undefined);
  const [hinted, setHinted] = useState(false);

  const submit = (value: number | null) => { setGiven(value); record(b.id, { type: "predict", guess: value }); answer(b.id); };
  const result = (): ReactNode => {
    if (given === null || given === undefined) return <><Inline text={b.giveUp} /> <Inline text={b.reveal} /></>;
    const gap = given - b.answer;
    const branch = !b.feedback ? "" : Math.abs(gap) <= b.tolerance ? b.feedback.close : gap > 0 ? b.feedback.high : b.feedback.low;
    return (
      <>
        {tr(<>예측은 {given}{b.unit}, 실제는 약 <b>{b.answer}{b.unit}</b>입니다{b.answerNote && <>(<Inline text={b.answerNote} />)</>}.{" "}</>, <>Your prediction was {given}{b.unit}; the actual value is about <b>{b.answer}{b.unit}</b>{b.answerNote && <> (<Inline text={b.answerNote} />)</>}.{" "}</>)}
        {branch && <><Inline text={branch} />{" "}</>}
        <Inline text={b.reveal} />
      </>
    );
  };

  // Once answered, the question gives way to the comparison so the figure below gets the room.
  if (given !== undefined) return <div className="fbslot"><Feedback kind="info">{result()}</Feedback></div>;
  return (
    <div className="q">
      <p className="qk" data-chrome>{S.kinds.predict}</p>
      <p className="qt"><Inline text={b.prompt} /></p>
      <div className="ctl">
        <label htmlFor={uid}>{S.myGuess}</label>
        <input type="range" id={uid} min={b.min} max={b.max} value={guess} onChange={(e) => setGuess(+e.target.value)} />
        <output>{guess}{b.unit}</output>
      </div>
      <div className="row acts">
        <button type="button" className="btn pri" onClick={() => submit(guess)}>{S.submitGuess}</button>
        {b.hint && <button type="button" className="btn ghost" onClick={() => { setHinted(true); show(b.id); }}>{S.hint}</button>}
        <button type="button" className="btn ghost" onClick={() => submit(null)}>{S.idkButton}</button>
      </div>
      {hinted && b.hint && <div className="fbslot"><Feedback kind="info"><Inline text={b.hint} /></Feedback></div>}
    </div>
  );
}

/** Written answers are graded by the live tutor from M2 on. Until then the learner checks against the rubric. */
export const MARK_ICONS = {
  yes: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 5" /></svg>,
  partly: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 8h8" /></svg>,
  no: <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>,
};

/** One try at a written question: what the learner wrote, and what the tutor said once it has answered. */
type Turn = { answer: string; result: Evaluation | null };

/** The tutor's words on one try, under the grade it gave. */
export function TutorReply({ result }: { result: Pick<Evaluation, "verdict" | "reply"> }) {
  const kind: Kind = result.verdict === "correct" ? "ok" : result.verdict === "wrong" ? "no" : "info";
  const label = result.verdict === "partial" ? S.partial : result.verdict === "wrong" ? S.notRight : undefined;
  return <Feedback kind={kind} label={label}><Inline text={sansTag(kind, result.reply)} /></Feedback>;
}

/**
 * A question answered in writing. With a tutor, the answer is read and graded, and a try that is not right gets
 * a question back instead of the answer: the learner tries again, up to the point where the tutor explains.
 * Without one, the learner checks the answer against the rubric. "모르겠음" always opens the way on.
 */
export function Free({ b }: { b: Of<"free"> }) {
  const { answer, show, tutor, saved, record } = useStep();
  const before = saved[b.id]?.type === "free" ? (saved[b.id] as AnswerOf<"free">) : null;
  const [text, setText] = useState(before?.end === "self" ? (before.selfAnswer ?? "") : "");
  const [turns, setTurns] = useState<Turn[]>(() => (before?.tries ?? []).map(({ answer: written, ...result }) => ({ answer: written, result })));
  const [state, setState] = useState<"writing" | "hint" | "pending" | "failed" | "self" | "gaveUp">(before?.end ?? "writing");
  /** Keeps the tries that have a reply, and how the question was left. */
  const keep = (now: Turn[], end: "self" | "gaveUp" | null, selfAnswer?: string) =>
    record(b.id, { type: "free", tries: now.flatMap((t) => (t.result ? [{ answer: t.answer, verdict: t.result.verdict, points: t.result.points, errors: t.result.errors, gap: t.result.gap, reply: t.result.reply, move: t.result.move }] : [])), end, ...(selfAnswer ? { selfAnswer } : {}) });
  const [failure, setFailure] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);

  const last = turns.at(-1)?.result ?? null;
  const passed = last?.move === "advance";
  const done = passed || state === "self" || state === "gaveUp";
  const pending = state === "pending";

  const submit = () => {
    const written = text.trim();
    if (!written || pending || done) return;
    if (!tutor) { setState("self"); keep(turns, "self", written); answer(b.id); return; }
    const earlier = turns.flatMap((t) => (t.result && t.result.move !== "advance" ? [{ answer: t.answer, reply: t.result.reply, move: t.result.move }] : []));
    setTurns([...turns, { answer: written, result: null }]);
    setText("");
    setState("pending");
    show(b.id);
    call.current = new AbortController();
    tutor.evaluate({ block: b.id, answer: written, earlier }, call.current.signal).then(
      (result) => {
        const now = [...turns, { answer: written, result }];
        setTurns(now);
        keep(now, null);
        setState("writing");
        if (result.move === "advance") answer(b.id);
        else { show(b.id); requestAnimationFrame(() => box.current?.focus({ preventScroll: true })); }
      },
      (e: Error) => {
        if (e.name === "AbortError") return;
        // The try that got no reply goes back into the box, so nothing the learner wrote is lost.
        setTurns((now) => now.slice(0, -1));
        setText(written);
        setFailure(e.message);
        setState("failed");
        show(b.id);
      },
    );
  };

  return (
    <div className="q">
      <p className="qk" data-chrome>{S.kinds.free}</p>
      <p className="qt"><Inline text={b.prompt} /></p>
      {turns.length > 0 && (
        <div className="thread" aria-live="polite">
          {turns.map((t, i) => (
            <div key={i} className="turn" data-latest={i === turns.length - 1 ? "" : undefined}>
              <p className="mine"><span className="lbl" data-chrome>{S.myAnswer}</span>{t.answer}</p>
              {t.result ? <TutorReply result={t.result} /> : <p className="reading" role="status">{S.tutorReading}<span className="dots3" aria-hidden="true"><i /><i /><i /></span></p>}
            </div>
          ))}
        </div>
      )}
      {!passed && (
        <>
          <textarea className="answerbox" ref={box} value={text} readOnly={pending} aria-label={b.prompt}
            placeholder={turns.length > 0 && !pending && !done ? S.continueAnswer : undefined}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }} />
          <div className="row acts">
            <button type="button" className="btn pri" disabled={text.trim() === "" || pending || done} title={`${S.submit} (${S.submitKey})`} onClick={submit}>{state === "failed" ? S.retry : S.submit}</button>
            {state === "failed" && <button type="button" className="btn" onClick={() => { setState("self"); keep(turns, "self", text.trim()); answer(b.id); }}>{S.selfCheck}</button>}
            <button type="button" className="btn ghost" disabled={pending} onClick={() => { if (!done) { setState("hint"); show(b.id); } }}>{S.hint}</button>
            <button type="button" className="btn ghost" disabled={pending} onClick={() => { setState("gaveUp"); keep(turns, "gaveUp"); answer(b.id); }}>{S.idkButton}</button>
          </div>
        </>
      )}
      <div className="fbslot">
        {state === "hint" && <Feedback kind="info"><Inline text={b.hint} /></Feedback>}
        {state === "failed" && <Feedback kind="info" label={failure.replace(/\.$/, "")}>{S.tutorFailed}</Feedback>}
        {state === "gaveUp" && <Feedback kind="info"><Inline text={b.giveUp} /></Feedback>}
        {state === "self" && (
          <Feedback kind="info">
            {tutor ? S.selfCheckIntro : S.noLiveTutor}
            <ul>{b.rubric.map((r, i) => <li key={i}><Inline text={r} /></li>)}</ul>
          </Feedback>
        )}
        {passed && last.verdict !== "correct" && (
          <div className="marks">
            <p className="lbl" data-chrome>{S.rubric}</p>
            <ul>
              {b.rubric.map((r, i) => {
                const met = last.points[i]?.met ?? "no";
                return <li key={i} className={met}>{MARK_ICONS[met]}<span><span className="met">{S.marks[met]}</span><Inline text={r} /></span></li>;
              })}
            </ul>
          </div>
        )}
        {done && <Feedback kind="info" label={S.modelAnswer}><Inline text={b.modelAnswer} /></Feedback>}
      </div>
    </div>
  );
}
