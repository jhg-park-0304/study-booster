import { useId, useState, type ReactNode } from "react";
import type { Block } from "../schema.ts";
import { Feedback, Inline, S, kindOf, sansTag, useStep, type Kind } from "./text.tsx";

type Of<T extends Block["type"]> = Extract<Block, { type: T }>;

export function Choice({ b }: { b: Of<"choice"> }) {
  const { answer, show } = useStep();
  const [picked, setPicked] = useState<number | null>(null);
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
            data-verdict={picked === i ? o.verdict : undefined} onClick={() => { setPicked(i); answer(b.id); }}>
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
  const { answer, show } = useStep();
  const uid = useId();
  const [values, setValues] = useState<string[]>(() => b.fields.map(() => ""));
  const [marks, setMarks] = useState<(null | "empty" | "ok" | "no")[]>(() => b.fields.map(() => null));
  const [message, setMessage] = useState<{ kind: Kind; text: string } | null>(null);

  const check = () => {
    const next = b.fields.map((f, i) => {
      const raw = values[i]!.trim();
      if (raw === "") return "empty" as const;
      return Math.abs(parseFloat(raw) - f.answer) <= (f.tolerance ?? 0) ? ("ok" as const) : ("no" as const);
    });
    setMarks(next);
    // An empty field is not an attempt: nothing is graded as a whole and the screen does not move on.
    if (next.includes("empty")) { setMessage({ kind: "info", text: S.fillAll }); show(b.id); return; }
    setMessage(next.every((m) => m === "ok") ? { kind: "ok", text: b.feedback.allCorrect } : { kind: "info", text: b.feedback.otherwise });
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
        <button type="button" className="btn ghost" onClick={() => { setMessage({ kind: "info", text: b.giveUp }); answer(b.id); }}>{S.idkButton}</button>
      </div>
      <div className="fbslot">{message && <Feedback kind={message.kind}><Inline text={sansTag(message.kind, message.text)} /></Feedback>}</div>
    </div>
  );
}

export function Predict({ b }: { b: Of<"predict"> }) {
  const { answer, show } = useStep();
  const uid = useId();
  const [guess, setGuess] = useState(b.start ?? (b.min + b.max) / 2);
  const [result, setResult] = useState<ReactNode>(null);
  const [hinted, setHinted] = useState(false);

  const submit = (given: number | null) => {
    if (given === null) {
      setResult(<><Inline text={b.giveUp} /> <Inline text={b.reveal} /></>);
    } else {
      const gap = given - b.answer;
      const branch = !b.feedback ? "" : Math.abs(gap) <= b.tolerance ? b.feedback.close : gap > 0 ? b.feedback.high : b.feedback.low;
      setResult(
        <>
          예측은 {given}{b.unit}, 실제는 약 <b>{b.answer}{b.unit}</b>입니다{b.answerNote && <>(<Inline text={b.answerNote} />)</>}.{" "}
          {branch && <><Inline text={branch} />{" "}</>}
          <Inline text={b.reveal} />
        </>,
      );
    }
    answer(b.id);
  };

  // Once answered, the question gives way to the comparison so the figure below gets the room.
  if (result) return <div className="fbslot"><Feedback kind="info">{result}</Feedback></div>;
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
export function Free({ b }: { b: Of<"free"> }) {
  const { answer, show } = useStep();
  const [text, setText] = useState("");
  const [state, setState] = useState<"writing" | "hint" | "submitted" | "gaveUp">("writing");
  const done = state === "submitted" || state === "gaveUp";
  return (
    <div className="q">
      <p className="qk" data-chrome>{S.kinds.free}</p>
      <p className="qt"><Inline text={b.prompt} /></p>
      <textarea className="answerbox" value={text} onChange={(e) => setText(e.target.value)} aria-label={b.prompt} />
      <div className="row acts">
        <button type="button" className="btn pri" disabled={text.trim() === ""} onClick={() => { setState("submitted"); answer(b.id); }}>{S.submit}</button>
        <button type="button" className="btn ghost" onClick={() => { if (!done) { setState("hint"); show(b.id); } }}>{S.hint}</button>
        <button type="button" className="btn ghost" onClick={() => { setState("gaveUp"); answer(b.id); }}>{S.idkButton}</button>
      </div>
      <div className="fbslot">
        {state === "hint" && <Feedback kind="info"><Inline text={b.hint} /></Feedback>}
        {state === "gaveUp" && <Feedback kind="info"><Inline text={b.giveUp} /></Feedback>}
        {state === "submitted" && (
          <Feedback kind="info">
            {S.noLiveTutor}
            <ul>{b.rubric.map((r, i) => <li key={i}><Inline text={r} /></li>)}</ul>
          </Feedback>
        )}
        {done && <Feedback kind="info" label={S.modelAnswer}><Inline text={b.modelAnswer} /></Feedback>}
      </div>
    </div>
  );
}
