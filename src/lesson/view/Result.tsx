import { useEffect, useRef, useState } from "react";
import { isQuestionBlock, type Finish } from "../progress.ts";
import type { Lesson } from "../schema.ts";
import { tr } from "../../lang.ts";
import { Inline, S } from "./text.tsx";

/** "2026-12-24" as "12월 24일", with the year when it is not this one. */
function day(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return tr(`${y === new Date().getFullYear() ? "" : `${y}년 `}${m}월 ${d}일`, `${["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][m - 1]} ${d}${y === new Date().getFullYear() ? "" : `, ${y}`}`);
}

type Props = {
  lesson: Lesson; finish: Finish;
  /** Whether a lesson of this kind leaves a record and cards at all (a book's whole lesson does). */
  keeps: boolean;
  onBack: () => void; onGo: (index: number) => void; onRestart: () => Promise<void>;
  /** Leaves the lesson for the home screen. */
  onLeave?: () => void;
  /** Opens the study record this lesson was written into. */
  onRecord?: () => void;
};

/**
 * The sheet a finished lesson ends on: how the first tries went, what was left in the study folder, and the
 * questions worth another look. First tries are what is counted, because that is what the review schedule goes by.
 */
export function Result({ lesson, finish, keeps, onBack, onGo, onRestart, onLeave, onRecord }: Props) {
  const R = S.result;
  const { right, total, missed } = finish.firstTry;
  const again = missed.flatMap((id) => {
    const index = lesson.steps.findIndex((s) => s.blocks.some((b) => isQuestionBlock(b) && b.id === id));
    const block = lesson.steps[index]?.blocks.find((b) => isQuestionBlock(b) && b.id === id);
    return block && isQuestionBlock(block) ? [{ id, index, step: lesson.steps[index]!, prompt: block.prompt }] : [];
  });
  const [asking, setAsking] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (asking) confirm.current?.focus(); }, [asking]);
  const restart = () => {
    setState("busy");
    onRestart().catch(() => setState("failed"));
  };

  return (
    <>
      <div className="col result">
        <header className="stephead">
          <p className="eyebrow" data-chrome>{R.eyebrow}</p>
          <h2 tabIndex={-1}>{R.title}</h2>
        </header>
        <div className="body">
          <p className="score">
            {total > 0
              ? <><b>{right}<span> / {total}</span></b>{R.firstTry}</>
              : R.nothingGraded}
          </p>
          {keeps ? (
            <dl className="kept">
              <div>
                <dt>{R.cards}</dt>
                <dd>{finish.cards.length ? R.cardsMade(finish.cards.length, finish.firstDue ? day(finish.firstDue) : null) : R.cardsNone}</dd>
              </div>
              {finish.record && (
                <div>
                  <dt>{R.record}</dt>
                  <dd>{finish.record.by === "tutor" ? R.recordTutor : R.recordPlain}{onRecord ? <> <button type="button" className="link" onClick={onRecord}>{R.recordSee}</button></> : <code>{`books/${lesson.meta.book}/concepts/${finish.record.file}`}</code>}</dd>
                </div>
              )}
              <div>
                <dt>{R.map}</dt>
                <dd>{R.maps[finish.map]}</dd>
              </div>
            </dl>
          ) : <p className="small">{lesson.meta.partial ? R.partialLesson : R.exampleLesson}</p>}
          {again.length > 0 && (
            <section className="again">
              <h3>{R.again}</h3>
              <p className="small">{R.againWhy}</p>
              <ul>
                {again.map((q) => (
                  <li key={q.id}>
                    <button type="button" onClick={() => onGo(q.index)}>
                      <span className="at">{tr(`${q.step.stage}단계`, `Stage ${q.step.stage}`)} · {q.step.title}</span>
                      <span className="what"><Inline text={q.prompt} /></span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
      <footer className="foot" data-chrome>
        <p className="pos"><span className="why" role={state === "failed" ? "alert" : undefined}>{state === "failed" ? R.restartFailed : asking ? (keeps ? R.restartAsk : R.restartAskPlain) : ""}</span></p>
        {asking ? (
          <>
            <button className="btn" type="button" disabled={state === "busy"} onClick={() => { setAsking(false); setState("idle"); }}>{R.cancel}</button>
            <button className="btn pri next" type="button" ref={confirm} disabled={state === "busy"} onClick={restart}>{R.restartYes}</button>
          </>
        ) : (
          <>
            <button className="btn" type="button" onClick={() => setAsking(true)}>{R.restart}</button>
            <button className="btn" type="button" onClick={onBack}>{R.back}</button>
            {onLeave && <button className="btn pri next" type="button" onClick={onLeave}>{S.leave}</button>}
          </>
        )}
      </footer>
    </>
  );
}
