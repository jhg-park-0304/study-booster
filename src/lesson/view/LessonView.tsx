import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { QUESTION_TYPES, type Block, type Lesson, type Step } from "../schema.ts";
import { Bars, Flow, Sandbox, Strip } from "./figures.tsx";
import { Choice, Free, Numeric, Predict } from "./questions.tsx";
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
  step: Step; base: string; split: boolean; revealAll: boolean; index: number; total: number;
  onGo: (index: number) => void; onStaged: (index: number, staged: boolean) => void;
};

/** How long the sheet takes to open for the stage (styles.css, `.lesson` and `stage-in`). */
const STAGE_MS = 500;

/**
 * One screen of the sheet: its heading and blocks, the stage, and the way on along the bottom.
 * The way on opens once every question here has an answer.
 * `split` says the window has room and this screen has a figure. Then, from the moment a figure is drawn, the
 * figures leave the reading column for the stage beside it, so a figure opens next to the answer that unlocked it.
 * Until then there is no stage. Otherwise the figures stay in the column, in the lesson's order.
 */
function StepView({ step, base, split, revealAll, index, total, onGo, onStaged }: StepProps) {
  const [answered, setAnswered] = useState<ReadonlySet<string>>(new Set());
  // The question last acted on. Each act counts, so choosing another option brings its response into view too.
  const [acted, setActed] = useState<{ id: string; n: number } | null>(null);
  const show = useCallback((id: string) => setActed((prev) => ({ id, n: (prev?.n ?? 0) + 1 })), []);
  const answer = useCallback((id: string) => { setAnswered((prev) => (prev.has(id) ? prev : new Set(prev).add(id))); show(id); }, [show]);
  const context = useMemo(() => ({ answered, answer, show, revealAll }), [answered, answer, show, revealAll]);
  const column = useRef<HTMLDivElement>(null);
  const foot = useRef<HTMLElement>(null);
  const opened = useRef(new Set<string>());
  useEffect(() => {
    const screen = column.current?.parentElement;
    if (!acted || revealAll || !screen || !foot.current) return;
    const first = answered.has(acted.id) && !opened.current.has(acted.id);
    if (first) opened.current.add(acted.id);
    return bringIntoView(screen, foot.current, acted.id, first);
    // Runs once per act; `answered` is read as it stands at that moment.
  }, [acted, revealAll]);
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
          <p className="eyebrow" data-chrome>{step.stage}단계 · {S.stages[step.stage]}</p>
          <h2 tabIndex={-1}>{step.title}</h2>
        </header>
        <div className="body">{step.blocks.map((b, i) => (staged && isFigure(b) ? null : <BlockView key={i} b={b} base={base} />))}</div>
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
          <span className="why" aria-live="polite">{waiting ? S.answerFirst : last ? S.lastScreen : ""}</span>
        </p>
        <button className="btn" type="button" disabled={index === 0} onClick={() => onGo(index - 1)}>{S.prev}</button>
        {!last && <button className="btn pri next" type="button" disabled={waiting} onClick={() => onGo(index + 1)}>{S.next}</button>}
      </footer>
    </StepContext.Provider>
  );
}

type LessonProps = { lesson: Lesson; base: string; split?: boolean; revealAll?: boolean };

/**
 * One lesson: what is being studied, how far along it is, and the current screen. `base` is where the
 * lesson's files are served. The current screen is one sheet in the middle of the window. `split` says the window
 * has room for the figure stage beside the reading column; the sheet opens to hold it only while a figure is drawn.
 * `revealAll` opens every gated block and the way on without an answer; the render check uses it to see
 * the whole lesson.
 */
export function LessonView({ lesson, base, split = false, revealAll = false }: LessonProps) {
  const [index, setIndex] = useState(0);
  const [visited, setVisited] = useState<ReadonlySet<number>>(new Set([0]));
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
  const paired = figured(step) && staged.has(index);

  const go = (k: number) => {
    const next = Math.min(lesson.steps.length - 1, Math.max(0, k));
    moved.current = true;
    setIndex(next);
    setVisited((prev) => new Set(prev).add(next));
  };
  // A new screen starts from its top, and the keyboard starts from its heading.
  useEffect(() => {
    if (!moved.current) return;
    scrollTo(0, 0);
    card.current?.querySelector<HTMLElement>(":scope > div:not([hidden]) h2")?.focus({ preventScroll: true });
  }, [index]);
  useEffect(() => { document.title = `${lesson.meta.title} · Study Booster`; }, [lesson.meta.title]);

  return (
    <main className={split ? "main wide" : "main"}>
      <header className="head">
        <p className="crumb">
          {lesson.meta.chapter && <b>{lesson.meta.chapter}</b>}
          <span className="depth">{lesson.meta.depth === "deep" ? S.deep : S.skim}</span>
        </p>
        <h1>{lesson.meta.title}</h1>
        <ol className="stages" aria-label="학습 단계">
          {S.stages.map((name, s) => {
            const screens = stages.flatMap((stage, i) => (stage === s ? [i] : []));
            const seen = screens.filter((i) => i <= index).length;
            const state = !screens.length ? "none" : s < step.stage ? "done" : s === step.stage ? "cur" : "todo";
            return (
              <li key={s} className={state} title={`${s}단계 ${name}`} aria-current={s === step.stage ? "step" : undefined}>
                <span className="track"><span className="fill" style={{ transform: `scaleX(${screens.length ? seen / screens.length : 0})` }} /></span>
                <span className="num">{s}<span className="name"> {name}</span></span>
              </li>
            );
          })}
        </ol>
        {lesson.meta.partial && <p className="proto">일부 단계만 담은 수업입니다. {Math.min(...stages)}~{Math.max(...stages)}단계가 들어 있습니다.</p>}
      </header>
      <div className="deck">
      <section className={paired ? "lesson paired" : "lesson"} ref={card}>
        {/* Visited screens stay mounted, so going back shows the answers already given. */}
        {lesson.steps.map((s, i) => visited.has(i) && (
          <div key={s.id} className="step" hidden={i !== index}>
            <StepView step={s} base={base} split={figured(s)} revealAll={revealAll} index={i} total={lesson.steps.length} onGo={go} onStaged={onStaged} />
          </div>
        ))}
      </section>
      </div>
    </main>
  );
}
