import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { post } from "../../tutor/client.ts";
import { tr } from "../../lang.ts";
import type { Tutor } from "../../tutor/protocol.ts";
import type { Session } from "../../tutor/session.ts";
import { isAnswered, type Finish } from "../progress.ts";
import { QUESTION_TYPES, type Block, type Lesson, type Step } from "../schema.ts";
import { Bars, Flow, Sandbox, Strip } from "./figures.tsx";
import { Choice, Free, Numeric, Predict } from "./questions.tsx";
import { Result } from "./Result.tsx";
import { bringIntoView } from "./reveal.ts";
import { Feedback, Inline, S, StepContext, useStep } from "./text.tsx";

function Uncertain({ why }: { why?: string }) {
  return why ? <span className="uncertain" title={why}>{S.uncertain}</span> : null;
}

const isQuestion = (b: Block): b is Extract<Block, { type: (typeof QUESTION_TYPES)[number] }> =>
  (QUESTION_TYPES as readonly string[]).includes(b.type);
const FIGURE_TYPES: readonly Block["type"][] = ["bars", "flow", "strip", "sandbox"];
const isFigure = (b: Block) => FIGURE_TYPES.includes(b.type);

function BlockView({ b, base }: { b: Block; base: string }) {
  const { answered, revealAll } = useStep();
  const open = revealAll || b.revealAfter === undefined || answered.has(b.revealAfter);
  // A block that an answer opens arrives with a short motion, once. A previewed block is already there, and so is
  // one that is open when it is first drawn: the figure a new stage brings in with it.
  const [arriving, setArriving] = useState(b.revealAfter !== undefined && !b.preview && !open);
  // A gated block stays hidden until its question is answered, unless it asks to be previewed.
  if (!open && !b.preview) return null;

  // A figure, its controls and its notes are framed as one unit.
  const exhibit = (figure: ReactNode) => <div className="exhibit">{figure}</div>;
  const body = (() => {
    switch (b.type) {
      case "prose":
        if (b.tone === "note") return <div className="fbslot"><Feedback kind="info" label={b.label}><Uncertain why={b.uncertain} /><Inline text={b.text} /></Feedback></div>;
        return <p className={b.tone === "aside" ? "small" : undefined}><Uncertain why={b.uncertain} /><Inline text={b.text} /></p>;
      case "scenario": return <p className="scenario"><span className="lbl" data-chrome>{S.scenario}</span><Uncertain why={b.uncertain} /><Inline text={b.text} /></p>;
      case "choice": return <Choice b={b} />;
      case "numeric": return <Numeric b={b} />;
      case "predict": return <Predict b={b} />;
      case "free": return <Free b={b} />;
      case "bars": return exhibit(<Bars b={b} />);
      case "flow": return exhibit(<Flow b={b} />);
      case "strip": return exhibit(<Strip b={b} locked={!open} />);
      case "sandbox": return exhibit(<Sandbox b={b} base={base} />);
    }
  })();
  // The wrapper is how the screen finds a question and what its answer opened (see reveal.ts).
  return (
    <div className={["blk", !open && "locked", open && arriving && "arrive"].filter(Boolean).join(" ")} inert={!open}
      data-block={"id" in b ? b.id : undefined} data-after={b.revealAfter}
      // A drawing inside has animations of its own, and their endings pass through here.
      onAnimationEnd={(e) => e.target === e.currentTarget && setArriving(false)}>
      {body}
    </div>
  );
}

type StepProps = {
  step: Step; base: string; split: boolean; revealAll: boolean; index: number; total: number; tutor: Tutor | null;
  session: Session;
  /** How the end of the lesson stands, for the last screen: what its button does and what is said beside it. */
  ending: { state: "none" | "ready" | "busy" | "failed" | "done"; note: string; onFinish: () => void; onResult: () => void };
  /** Called while this is the screen in view, with the questions answered on it so far. */
  onWhere?: (where: { step: string; title: string; answered: string[] }) => void;
  onGo: (index: number) => void; onStaged: (index: number, staged: boolean) => void;
  /** This screen ends a stretch of the lesson: a good place to stop for the day. */
  pause: boolean;
  /** The lesson's path when a note about a screen can be kept ("this explanation is off"); null when nothing is kept. */
  flag: string | null;
};

/** "This explanation is off": a mark on the screen, with a note if the learner has one. It is kept for mending the lesson and the tutor's instructions. */
function Flag({ lesson, step }: { lesson: string; step: string }) {
  const [state, setState] = useState<"shut" | "open" | "busy" | "sent" | "failed">("shut");
  const [note, setNote] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);
  // The form opens at the foot of the screen, where the way on would cover it: it is brought to the middle.
  useEffect(() => { if (state === "open") { box.current?.focus({ preventScroll: true }); box.current?.scrollIntoView({ block: "center", behavior: "smooth" }); } }, [state]);
  const send = () => { setState("busy"); post("/api/flag", { lesson, step, note: note.trim() }).then(() => { setState("sent"); setNote(""); }, () => setState("failed")); };
  if (state === "shut") return <p className="flag" data-chrome><button type="button" className="link" onClick={() => setState("open")}>{S.flag.open}</button></p>;
  if (state === "sent") return <p className="flag small" role="status" data-chrome>{S.flag.sent}</p>;
  return (
    <form className="flag open" data-chrome onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label className="small" htmlFor={`flag-${step}`}>{S.flag.ask}</label>
      <textarea id={`flag-${step}`} className="answerbox" ref={box} rows={2} maxLength={1000} value={note} placeholder={S.flag.placeholder} onChange={(e) => setNote(e.target.value)} />
      <div className="row">
        <button type="submit" className="btn" disabled={state === "busy"}>{S.flag.send}</button>
        <button type="button" className="btn ghost" disabled={state === "busy"} onClick={() => setState("shut")}>{S.flag.cancel}</button>
        {state === "failed" && <span className="formfail" role="alert">{S.flag.failed}</span>}
      </div>
    </form>
  );
}

/** How long the sheet takes to open for the stage (styles.css, `.lesson` and `stage-in`). */
const STAGE_MS = 500;

/**
 * One screen of the sheet: its heading and blocks, the stage, and the way on along the bottom.
 * The way on opens once every question here has an answer.
 * `split` says the window has room and this screen has a figure. Then, from the moment a figure is drawn, the
 * figures leave the reading column for the stage beside it, so a figure opens next to the answer that unlocked it.
 * Until then there is no stage. Otherwise the figures stay in the column, in the lesson's order.
 */
function StepView({ step, base, split, revealAll, index, total, tutor, session, ending, onWhere, onGo, onStaged, pause, flag }: StepProps) {
  // A lesson picked up again starts each screen from the answers already given on it.
  const [saved] = useState(() => session.state.answers);
  const [answered, setAnswered] = useState<ReadonlySet<string>>(() => new Set(step.blocks.flatMap((b) => (isQuestion(b) && isAnswered(saved[b.id]) ? [b.id] : []))));
  // The question last acted on. Each act counts, so choosing another option brings its response into view too.
  const [acted, setActed] = useState<{ id: string; n: number } | null>(null);
  const show = useCallback((id: string) => setActed((prev) => ({ id, n: (prev?.n ?? 0) + 1 })), []);
  const answer = useCallback((id: string) => { setAnswered((prev) => (prev.has(id) ? prev : new Set(prev).add(id))); show(id); }, [show]);
  const context = useMemo(() => ({ answered, answer, show, revealAll, tutor, saved, record: session.record }), [answered, answer, show, revealAll, tutor, saved, session]);
  const column = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);
  // What an answer opened has been brought into view once. Answers that were there from the start count as shown.
  const opened = useRef(new Set<string>(answered));
  useEffect(() => {
    const screen = column.current?.parentElement;
    if (!acted || revealAll || !screen || !foot.current) return;
    const first = answered.has(acted.id) && !opened.current.has(acted.id);
    if (first) opened.current.add(acted.id);
    return bringIntoView(screen, foot.current, acted.id, first);
    // Runs once per act; `answered` is read as it stands at that moment.
  }, [acted, revealAll]);
  useEffect(() => onWhere?.({ step: step.id, title: step.title, answered: [...answered] }), [onWhere, step, answered]);
  const drawn = step.blocks.filter(isFigure).some((b) => revealAll || b.preview || b.revealAfter === undefined || answered.has(b.revealAfter));
  const staged = split && drawn;
  // The lesson lays the screen out in two panes while it has a stage. Told before paint, so the stage never shows in one column.
  useLayoutEffect(() => onStaged(index, staged), [index, staged, onStaged]);
  // A drawing on the stage holds its playback until the stage has come in.
  const [settled, setSettled] = useState(revealAll);
  useEffect(() => {
    if (!staged || settled) return;
    const timer = setTimeout(() => setSettled(true), STAGE_MS);
    return () => clearTimeout(timer);
  }, [staged, settled]);
  // "모르겠다" counts as an answer, so a learner is never stuck on a screen.
  const waiting = !revealAll && step.blocks.some((b) => isQuestion(b) && !answered.has(b.id));
  const last = index === total - 1;
  return (
    <StepContext.Provider value={context}>
      <div className="col" ref={column}>
        <header className="stephead">
          <p className="eyebrow" data-chrome>{tr(`${step.stage}단계`, `Stage ${step.stage}`)} · {S.stages[step.stage]}</p>
          <h2 tabIndex={-1}>{step.title}</h2>
        </header>
        <div className="body">{step.blocks.map((b, i) => (staged && isFigure(b) ? null : <BlockView key={i} b={b} base={base} />))}</div>
        {flag && <Flag lesson={flag} step={step.id} />}
      </div>
      {staged && (
        <div className={settled ? "stage settled" : "stage"} role="region" aria-label={S.stage}>
          <div className="stagein">{step.blocks.map((b, i) => (isFigure(b) ? <BlockView key={i} b={b} base={base} /> : null))}</div>
        </div>
      )}
      <footer className="foot" ref={foot} data-chrome>
        <p className="pos">
          <span className="dots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i === index ? "on" : i < index ? "past" : undefined} />)}</span>
          <span className="count">{index + 1} / {total}</span>
          <span className="why" aria-live="polite">{waiting ? S.answerFirst : last ? ending.note : pause ? S.segmentEnd : ""}</span>
        </p>
        <button className="btn" type="button" disabled={index === 0 || (last && ending.state === "busy")} onClick={() => onGo(index - 1)}>{S.prev}</button>
        {!last && <button className="btn pri next" type="button" disabled={waiting} onClick={() => onGo(index + 1)}>{S.next}</button>}
        {last && ending.state === "done" && <button className="btn pri next" type="button" onClick={ending.onResult}>{S.seeResult}</button>}
        {last && ending.state !== "done" && ending.state !== "none" && (
          <button className="btn pri next" type="button" disabled={waiting || ending.state === "busy"} onClick={ending.onFinish}>{ending.state === "busy" ? S.finishing : S.finish}</button>
        )}
      </footer>
    </StepContext.Provider>
  );
}

/** A lesson left for at least this long opens with a question about where it was left. */
const RECALL_AFTER_MS = 3 * 60 * 60 * 1000;
/** The three stretches of a lesson: getting the picture (stages 0-2), the depth (3-5), and making it stay (6-8). */
const stretchOf = (stage: number) => (stage <= 2 ? 0 : stage <= 5 ? 1 : 2);

/**
 * Shown when a lesson is opened again after a break, before the screen it was left on: the learner writes where
 * they had got to, then sees the screens they went through to hold it against. Nothing is graded.
 */
function Recall({ lesson, session, leftAt, onDone }: { lesson: Lesson; session: Session; leftAt: string; onDone: () => void }) {
  const [text, setText] = useState("");
  const [shown, setShown] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (shown) heading.current?.focus({ preventScroll: true }); }, [shown]);
  const visited = new Set(session.state.visited);
  const seen = lesson.steps.filter((s) => visited.has(s.id) && s.id !== session.state.step);
  const at = lesson.steps.find((s) => s.id === session.state.step)!;
  const days = Math.floor((Date.now() - Date.parse(leftAt)) / 86_400_000);
  const check = () => { if (text.trim()) session.recalled(text.trim()); setShown(true); };
  return (
    <>
      <div className="col recall" data-chrome>
        <header className="stephead">
          <p className="eyebrow">{S.recall.eyebrow}</p>
          <h2 tabIndex={-1} ref={heading}>{S.recall.title}</h2>
        </header>
        <div className="body">
          {!shown ? (
            <>
              <p>{S.recall.away(days)} {S.recall.ask}</p>
              <textarea className="answerbox" ref={box} value={text} placeholder={S.recall.placeholder} aria-label={S.recall.title} maxLength={4000}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && text.trim()) { e.preventDefault(); check(); } }} />
            </>
          ) : (
            <>
              {text.trim() && <p className="mine"><span className="lbl">{S.recall.mine}</span>{text.trim()}</p>}
              <div className="marks">
                <p className="lbl">{S.recall.seen}</p>
                <ol className="seen">{seen.map((s) => <li key={s.id}><span className="met">{tr(`${s.stage}단계`, `Stage ${s.stage}`)}</span>{s.title}</li>)}</ol>
              </div>
              <Feedback kind="info" label={S.recall.stopped}>{tr(`${at.stage}단계`, `Stage ${at.stage}`)} {S.stages[at.stage]} · {at.title}</Feedback>
              <p className="small">{S.recall.compare}</p>
            </>
          )}
        </div>
      </div>
      <footer className="foot" data-chrome>
        <p className="pos" />
        {!shown && <button className="btn" type="button" onClick={onDone}>{S.recall.skip}</button>}
        {!shown
          ? <button className="btn pri next" type="button" disabled={!text.trim()} onClick={check}>{S.recall.check}</button>
          : <button className="btn pri next" type="button" onClick={onDone}>{S.recall.go}</button>}
      </footer>
    </>
  );
}

type LessonProps = {
  lesson: Lesson; base: string; session: Session; split?: boolean; revealAll?: boolean; tutor?: Tutor | null;
  /** When the lesson was last saved, if it was. */
  leftAt?: string | null;
  /** Leaves the lesson for the home screen. */
  onLeave?: () => void;
  /** Opens the concept's study record. Given for a book's lesson. */
  onRecord?: () => void;
  /** Starts the lesson again from its first screen, with nothing answered. */
  onRestart: () => Promise<void>;
  /** Told which screen is in view and what has been answered on it, so the tutor pane can answer about it. */
  onWhere?: StepProps["onWhere"];
};

/**
 * One lesson: what is being studied, how far along it is, and the current screen. `base` is where the
 * lesson's files are served. The current screen is one sheet in the middle of the window. `split` says the window
 * has room for the figure stage beside the reading column; the sheet opens to hold it only while a figure is drawn.
 * `revealAll` opens every gated block and the way on without an answer; the render check uses it to see
 * the whole lesson. `tutor` reads written answers; without one the learner checks them against the rubric.
 * `session` holds what the learner has done: the lesson opens where it was left, and its last screen finishes it.
 */
export function LessonView({ lesson, base, session, split = false, revealAll = false, tutor = null, leftAt = null, onWhere, onRestart, onLeave, onRecord }: LessonProps) {
  const indexOf = (id: string) => lesson.steps.findIndex((s) => s.id === id);
  const [index, setIndex] = useState(() => Math.max(0, indexOf(session.state.step)));
  const [visited, setVisited] = useState<ReadonlySet<number>>(() => new Set([index, ...session.state.visited.map(indexOf).filter((i) => i >= 0)]));
  // A book's whole lesson leaves a study record and review cards when it is finished. Other lessons are only marked finished.
  const keeps = base.startsWith("/lessons/books/") && !lesson.meta.partial;
  const [finish, setFinish] = useState<Finish | null>(session.finish);
  const [finishing, setFinishing] = useState<"no" | "busy" | "failed" | "unreachable">("no");
  // A finished lesson opens on what finishing did.
  const [result, setResult] = useState(session.finish !== null);
  // A lesson picked up after a break starts with the learner recalling where they were.
  const [recalling, setRecalling] = useState(() => !revealAll && session.saving && session.finish === null && index > 0 && leftAt !== null && Date.now() - Date.parse(leftAt) >= RECALL_AFTER_MS);
  const path = base.slice("/lessons/".length);
  const flag = session.saving && !revealAll && /^(examples|books)\//.test(path) ? path : null;
  const card = useRef<HTMLElement>(null);
  const moved = useRef(false);
  const step = lesson.steps[index]!;
  const stages = lesson.steps.map((s) => s.stage);
  const figured = (s: Step) => split && s.blocks.some(isFigure);
  // The screens that have their stage open.
  const [staged, setStaged] = useState<ReadonlySet<number>>(new Set());
  const onStaged = useCallback((i: number, on: boolean) => setStaged((prev) => {
    if (prev.has(i) === on) return prev;
    const next = new Set(prev);
    if (on) next.add(i); else next.delete(i);
    return next;
  }), []);
  const paired = !result && !recalling && figured(step) && staged.has(index);

  const go = (k: number) => {
    const next = Math.min(lesson.steps.length - 1, Math.max(0, k));
    const seen = new Set(visited).add(next);
    moved.current = true;
    setResult(false);
    setIndex(next);
    setVisited(seen);
    session.moved(lesson.steps[next]!.id, lesson.steps.flatMap((s, i) => (seen.has(i) ? [s.id] : [])));
  };
  const showResult = () => { moved.current = true; setResult(true); };
  const finishNow = () => {
    setFinishing("busy");
    session.finishLesson().then(
      (done) => { setFinish(done); setFinishing("no"); showResult(); },
      (e: Error) => setFinishing(e instanceof TypeError ? "unreachable" : "failed"),
    );
  };
  const ending: StepProps["ending"] = {
    state: finish ? "done" : revealAll || !session.saving ? "none" : finishing === "busy" ? "busy" : finishing === "no" ? "ready" : "failed",
    note: finish || revealAll || !session.saving ? S.lastScreen
      : finishing === "busy" ? (keeps && tutor ? S.finishingNote : "")
      : finishing === "failed" ? S.finishFailed : finishing === "unreachable" ? S.finishUnreachable
      : keeps ? S.finishNote : S.lastScreen,
    onFinish: finishNow, onResult: showResult,
  };
  // A new screen starts from its top, and the keyboard starts from its heading.
  useEffect(() => {
    if (!moved.current) return;
    scrollTo(0, 0);
    card.current?.querySelector<HTMLElement>(":scope > div:not([hidden]) h2")?.focus({ preventScroll: true });
  }, [index, result, recalling]);
  useEffect(() => { document.title = `${lesson.meta.title} · Study Booster`; }, [lesson.meta.title]);

  return (
    <main className={split ? "main wide" : "main"}>
      <header className="head">
        <p className="crumb">
          {lesson.meta.chapter && <b>{lesson.meta.chapter}</b>}
          <span className="depth">{lesson.meta.depth === "deep" ? S.deep : S.skim}</span>
        </p>
        <h1>{lesson.meta.title}</h1>
        <ol className="stages" aria-label={tr("학습 단계", "Lesson stages")}>
          {S.stages.map((name, s) => {
            const screens = stages.flatMap((stage, i) => (stage === s ? [i] : []));
            const seen = result ? screens.length : screens.filter((i) => i <= index).length;
            const state = !screens.length ? "none" : result || s < step.stage ? "done" : s === step.stage ? "cur" : "todo";
            return (
              <li key={s} className={state} title={tr(`${s}단계 ${name}`, `Stage ${s}: ${name}`)} aria-current={!result && s === step.stage ? "step" : undefined}>
                <span className="track"><span className="fill" style={{ transform: `scaleX(${screens.length ? seen / screens.length : 0})` }} /></span>
                <span className="num">{s}<span className="name"> {name}</span></span>
              </li>
            );
          })}
        </ol>
        {lesson.meta.partial && <p className="proto">{tr(`일부 단계만 담은 수업입니다. ${Math.min(...stages)}~${Math.max(...stages)}단계가 들어 있습니다.`, `This lesson holds only some of the stages: stages ${Math.min(...stages)}–${Math.max(...stages)}.`)}</p>}
      </header>
      <div className="deck">
      <section className={paired ? "lesson paired" : "lesson"} ref={card}>
        {/* Visited screens stay mounted, so going back shows the answers already given. */}
        {lesson.steps.map((s, i) => visited.has(i) && (
          <div key={s.id} className="step" hidden={result || recalling || i !== index}>
            <StepView step={s} base={base} split={figured(s)} revealAll={revealAll} index={i} total={lesson.steps.length} tutor={revealAll ? null : tutor}
              session={session} ending={ending} onWhere={i === index ? onWhere : undefined} onGo={go} onStaged={onStaged} flag={flag}
              pause={session.saving && !revealAll && i < lesson.steps.length - 1 && stretchOf(s.stage) !== stretchOf(lesson.steps[i + 1]!.stage)} />
          </div>
        ))}
        {recalling && leftAt && (
          <div className="step">
            <Recall lesson={lesson} session={session} leftAt={leftAt} onDone={() => { moved.current = true; setRecalling(false); }} />
          </div>
        )}
        {result && finish && (
          <div className="step">
            <Result lesson={lesson} finish={finish} keeps={keeps} onBack={() => go(lesson.steps.length - 1)} onGo={go} onRestart={onRestart} onLeave={onLeave} onRecord={onRecord} />
          </div>
        )}
      </section>
      </div>
    </main>
  );
}
