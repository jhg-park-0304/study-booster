/**
 * The day's review: one card at a time, answered in writing before anything is shown.
 *
 * What moves a card's schedule is the first answer. A second try and the tutor's explanation are teaching and
 * change nothing in the schedule, so the way on opens as soon as the first answer is graded.
 */
import { useEffect, useRef, useState } from "react";
import { Page, Waiting } from "../../app/Page.tsx";
import type { Route } from "../../app/route.ts";
import { awayText, dayText } from "../../app/text.ts";
import type { CardGrade } from "../../engine/card.ts";
import { tr } from "../../lang.ts";
import { MARK_ICONS, TutorReply } from "../../lesson/view/questions.tsx";
import { Feedback, Inline, S } from "../../lesson/view/text.tsx";
import type { DueCard, Graded } from "../../server/review.ts";
import { get, post, TutorError } from "../../tutor/client.ts";
import type { Grade } from "../cards.ts";

type Due = { on: string; cards: DueCard[]; next: { date: string; count: number } | null; total: number };
type Reply = CardGrade & { graded: Graded | null; modelAnswer: string | null };
type Turn = { answer: string; result: Reply | null };
/** How a card was left: the grade its first answer got, and where that put it (nothing, in a run that saves nothing). */
type Outcome = { card: DueCard; grade: Grade; graded: Graded | null };

const R = {
  title: tr("복습", "Review"),
  kinds: { recall: tr("기억", "Recall"), apply: tr("적용", "Application") } as const,
  varied: tr("같은 원리를 새 상황으로 바꾼 질문입니다.", "This question puts the same principle in a new situation."),
  varying: tr("튜터가 같은 원리를 다른 상황으로 바꿔 묻습니다", "The tutor is putting the same principle in a different situation"),
  write: tr("보지 않고 떠올려 적어 보세요", "Recall it without looking, and write it down"),
  show: tr("답 보기", "Show answer"),
  selfAsk: tr("모범 답과 비교해 스스로 채점해 주세요.", "Compare with the model answer and grade yourself."),
  self: { again: tr("기억 안 남", "Did not remember"), hard: tr("일부만", "Partly"), good: tr("맞음", "Correct") } as const,
  grades: { again: tr("다시", "Again"), hard: tr("일부", "Partly"), good: tr("맞음", "Correct") } as const,
  moved: {
    good: (when: string) => tr(`첫 답이 맞았습니다. 간격을 늘려 ${when}에 다시 묻습니다.`, `Your first answer was correct. The interval grows: you are asked again on ${when}.`),
    hard: (when: string) => tr(`첫 답이 일부만 맞았습니다. 같은 간격으로 ${when}에 다시 묻습니다.`, `Your first answer was partly correct. The interval stays the same: you are asked again on ${when}.`),
    again: (when: string) => tr(`첫 답이 맞지 않았습니다. 처음 간격으로 돌아가 ${when}에 다시 묻습니다.`, `Your first answer was not correct. The interval goes back to the start: you are asked again on ${when}.`),
  },
  unsaved: tr("저장하지 않는 실행이라 복습 일정은 바뀌지 않습니다.", "This run does not save, so the review schedule will not change."),
  retryNote: tr("일정은 첫 답으로 정해졌습니다. 이어서 답해 보거나 다음 카드로 넘어갈 수 있습니다.", "The schedule was set by your first answer. You can keep answering or go on to the next card."),
  lapsed: (n: number) => tr(`이 카드는 ${n}번 틀렸습니다. 카드를 반복하는 것보다 수업을 다시 보는 편이 빠릅니다.`, `You have missed this card ${n} time${n === 1 ? "" : "s"}. Going through the lesson again is quicker than repeating the card.`),
  openLesson: tr("수업 열기", "Open lesson"),
  next: tr("다음 카드", "Next card"),
  end: tr("복습 마치기", "Finish review"),
  answerFirst: tr("첫 답이 채점되면 다음 카드로 넘어갈 수 있습니다.", "You can go on to the next card once your first answer is graded."),
  points: tr("답에 있어야 할 것", "What the answer needs"),
};

const gradeOf = (verdict: CardGrade["verdict"]): Grade => (verdict === "correct" ? "good" : verdict === "partial" ? "hard" : "again");
const when = (on: string, graded: Graded) => tr(`${dayText(graded.due)}(${awayText(on, graded.due)})`, `${dayText(graded.due)} (${awayText(on, graded.due)})`);

type CardProps = {
  card: DueCard; on: string; tutor: boolean;
  /** The question the card is asked with today. It is asked for ahead of time, while the card before is answered. */
  question: Promise<{ q: string; varied: boolean }>;
  outcome: Outcome | null;
  onSettled: (outcome: Outcome) => void;
  go: (to: Route) => void;
};

function CardView({ card, on, tutor, question, outcome, onSettled, go }: CardProps) {
  const [asked, setAsked] = useState<{ q: string; varied: boolean } | null>(card.type === "apply" && tutor ? null : { q: card.q, varied: false });
  const [text, setText] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  // "self": the model answer is showing and the learner has not graded themselves yet. "closed": nothing more to do here.
  const [state, setState] = useState<"writing" | "pending" | "failed" | "self" | "closed">("writing");
  const [failure, setFailure] = useState("");
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);
  useEffect(() => {
    let live = true;
    question.then((found) => { if (live) setAsked(found); }, () => { if (live) setAsked({ q: card.q, varied: false }); });
    return () => { live = false; };
  }, [question, card.q]);
  useEffect(() => { if (asked) box.current?.focus({ preventScroll: true }); }, [asked]);

  const last = turns.at(-1)?.result ?? null;
  const pending = state === "pending";
  const closed = state === "closed";
  const written = text.trim();

  const submit = () => {
    if (!written || pending || closed || state === "self") return;
    const earlier = turns.flatMap((t) => (t.result && t.result.move !== "advance" ? [{ answer: t.answer, reply: t.result.reply, move: t.result.move }] : []));
    setTurns([...turns, { answer: written, result: null }]);
    setText("");
    setState("pending");
    call.current = new AbortController();
    post<Reply>("/api/review/answer", { id: card.id, answer: written, earlier }, call.current.signal).then(
      (result) => {
        setTurns((now) => now.map((t, i) => (i === now.length - 1 ? { ...t, result } : t)));
        if (!outcome) onSettled({ card, grade: gradeOf(result.verdict), graded: result.graded });
        if (result.move === "advance") { setModel(result.modelAnswer); setState("closed"); }
        else { setState("writing"); requestAnimationFrame(() => box.current?.focus({ preventScroll: true })); }
      },
      (e: Error) => {
        if (e.name === "AbortError") return;
        // The try that got no reply goes back into the box, so nothing the learner wrote is lost.
        setTurns((now) => now.slice(0, -1));
        setText(written);
        setFailure(e.message);
        setState("failed");
      },
    );
  };
  /** Shows the model answer. A card not graded yet is then graded: by `grade` if given, by the learner otherwise. */
  const reveal = (grade?: Grade) => {
    setBusy(true);
    post<{ a: string }>("/api/review/reveal", { id: card.id }).then(
      ({ a }) => { setModel(a); setBusy(false); if (outcome) setState("closed"); else if (grade) settle(grade); else setState("self"); },
      (e: Error) => { setBusy(false); setFailure(e.message); setState("failed"); },
    );
  };
  const settle = (grade: Grade) => {
    setBusy(true);
    post<Graded>("/api/review/self", { id: card.id, grade }).then(
      (graded) => { setBusy(false); onSettled({ card, grade, graded }); setState("closed"); },
      // A run that saves nothing still lets the review be walked through.
      (e: Error) => { setBusy(false); if (e instanceof TutorError && e.kind === "off") { onSettled({ card, grade, graded: null }); setState("closed"); } else { setFailure(e.message); setState("failed"); } },
    );
  };

  if (!asked) {
    return (
      <>
        <p className="eyebrow">{card.conceptTitle}</p>
        <Waiting>{R.varying}</Waiting>
      </>
    );
  }
  return (
    <>
      <header className="stephead">
        <p className="eyebrow">{card.conceptTitle} · {R.kinds[card.type]}</p>
        <h2 className="cardq" tabIndex={-1}><Inline text={asked.q} /></h2>
        {asked.varied && <p className="small">{R.varied}</p>}
      </header>
      <div className="body">
        <div className="q">
          {turns.length > 0 && (
            <div className="thread" aria-live="polite">
              {turns.map((t, i) => (
                <div key={i} className="turn">
                  <p className="mine"><span className="lbl">{S.myAnswer}</span>{t.answer}</p>
                  {t.result ? <TutorReply result={t.result} /> : <p className="reading" role="status">{S.tutorReading}<span className="dots3" aria-hidden="true"><i /><i /><i /></span></p>}
                </div>
              ))}
            </div>
          )}
          {!closed && state !== "self" && (
            <>
              <textarea className="answerbox" ref={box} value={text} readOnly={pending} aria-label={asked.q} placeholder={turns.length > 0 && !pending ? S.continueAnswer : R.write}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) { e.preventDefault(); if (tutor) submit(); else if (written) reveal(); } }} />
              <div className="row acts">
                {tutor
                  ? <button type="button" className="btn pri" disabled={!written || pending} title={`${S.submit} (${S.submitKey})`} onClick={submit}>{state === "failed" ? S.retry : S.submit}</button>
                  : <button type="button" className="btn pri" disabled={!written || busy} onClick={() => reveal()}>{R.show}</button>}
                {tutor && (state === "failed" || outcome) && <button type="button" className="btn" disabled={pending || busy} onClick={() => reveal()}>{outcome ? R.show : S.selfCheck}</button>}
                {!outcome && <button type="button" className="btn ghost" disabled={pending || busy} onClick={() => reveal("again")}>{S.idkButton}</button>}
              </div>
            </>
          )}
          <div className="fbslot">
            {state === "failed" && <Feedback kind="info" label={failure.replace(/\.$/, "")}>{S.tutorFailed}</Feedback>}
            {state === "self" && written && <p className="mine"><span className="lbl">{S.myAnswer}</span>{written}</p>}
            {last?.move === "advance" && last.verdict !== "correct" && (
              <div className="marks">
                <p className="lbl">{R.points}</p>
                <ul>{last.points.map((p, i) => <li key={i} className={p.met}>{MARK_ICONS[p.met]}<span><span className="met">{S.marks[p.met]}</span><Inline text={p.point} /></span></li>)}</ul>
              </div>
            )}
            {model !== null && (state === "self" || closed) && <Feedback kind="info" label={S.modelAnswer}><Inline text={model} /></Feedback>}
            {state === "self" && (
              <div className="selfgrade" role="group" aria-label={R.selfAsk}>
                <p className="small">{R.selfAsk}</p>
                <div className="row">
                  {(["again", "hard", "good"] as const).map((g) => <button key={g} type="button" className="btn" disabled={busy} onClick={() => settle(g)}>{R.self[g]}</button>)}
                </div>
              </div>
            )}
            {outcome && (
              <p className="moved" role="status">
                {outcome.graded ? R.moved[outcome.graded.grade](when(on, outcome.graded)) : R.unsaved}
                {!closed && outcome.graded && ` ${R.retryNote}`}
              </p>
            )}
            {outcome?.graded && outcome.graded.grade === "again" && outcome.graded.lapses >= 2 && (
              <div className="lapsed">
                <p>{R.lapsed(outcome.graded.lapses)}</p>
                {card.lesson && <button type="button" className="btn" onClick={() => go({ view: "lesson", path: card.lesson! })}>{R.openLesson}</button>}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

type Props = {
  /** Whether Claude Code is there to read answers. Without it the learner checks each answer against the model answer. */
  tutor: boolean;
  saving: boolean;
  /** Whether it is known yet what the server can do. */
  ready: boolean;
  go: (to: Route) => void;
  /** A card moved: what other screens show about the day has changed. */
  onChanged: () => void;
};

export function Review({ tutor, saving, ready, go, onChanged }: Props) {
  const [due, setDue] = useState<Due | null>(null);
  const [failed, setFailed] = useState("");
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<string, Outcome>>({});
  const [ended, setEnded] = useState(false);
  const questions = useRef(new Map<string, Promise<{ q: string; varied: boolean }>>());
  const sheet = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ready) return;
    get<Due>("/api/review").then(setDue, (e: Error) => setFailed(e.message));
  }, [ready]);

  const questionOf = (card: DueCard) => {
    let asked = questions.current.get(card.id);
    if (!asked) {
      asked = card.type === "apply" && tutor ? post<{ q: string; varied: boolean }>("/api/review/question", { id: card.id }) : Promise.resolve({ q: card.q, varied: false });
      questions.current.set(card.id, asked);
    }
    return asked;
  };
  // The next card's question is asked for while this one is answered, so a new scenario is ready when it is needed.
  const upcoming = due?.cards[index + 1];
  useEffect(() => { if (upcoming) void questionOf(upcoming).catch(() => {}); }, [upcoming?.id]);
  // A new card starts from its top, and the keyboard goes to its answer box (the card does that itself).
  useEffect(() => { if (index > 0 || ended) scrollTo(0, 0); }, [index, ended]);
  useEffect(() => { if (ended) sheet.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true }); }, [ended]);

  if (failed) return <Page title={R.title} fit><p className="formfail" role="alert">{tr("복습할 카드를 읽지 못했습니다.", "Could not read the cards to review.")} {failed}</p></Page>;
  if (!due) return <Page title={R.title} busy />;

  const total = due.cards.length;
  if (total === 0) {
    return (
      <Page title={R.title} fit className="quiet">
        <h2 className="quiettitle">{tr("오늘 복습할 카드는 없습니다", "No cards to review today")}</h2>
        <p className="hquiet">
          {due.next ? tr(`다음 복습은 ${dayText(due.next.date)}(${awayText(due.on, due.next.date)}), ${due.next.count}장입니다.`, `The next review is on ${dayText(due.next.date)} (${awayText(due.on, due.next.date)}), with ${due.next.count} card${due.next.count === 1 ? "" : "s"}.`) : due.total === 0 ? tr("수업을 마무리하면 그 개념의 복습 카드가 생깁니다.", "Finishing a lesson creates review cards for its concept.") : ""}
        </p>
        <div className="row acts"><button type="button" className="btn pri" onClick={() => go({ view: "home" })}>{tr("오늘로", "Back to Today")}</button></div>
      </Page>
    );
  }

  const done = Object.values(outcomes);
  if (ended) {
    const count = (g: Grade) => done.filter((o) => o.grade === g).length;
    const missed = done.filter((o) => o.grade !== "good");
    const soonest = done.flatMap((o) => (o.graded ? [o.graded.due] : [])).sort()[0];
    return (
      <Page title={R.title} crumb={tr(`${total}장 중 ${done.length}장`, `${done.length} of ${total} card${total === 1 ? "" : "s"}`)} className="result"
        foot={<><p className="pos"><span className="why">{saving ? "" : R.unsaved}</span></p><button type="button" className="btn pri next" onClick={() => go({ view: "home" })}>{tr("오늘로", "Back to Today")}</button></>}>
        <div ref={sheet}>
          <header className="stephead">
            <p className="eyebrow">{tr("복습 끝", "Review done")}</p>
            <h2 tabIndex={-1}>{tr("오늘 복습을 마쳤습니다", "You finished today's review")}</h2>
          </header>
          <div className="body">
            <p className="score"><b>{count("good")}<span> / {done.length}</span></b>{tr("첫 답이 맞은 카드입니다.", "Cards with a correct first answer.")}</p>
            <dl className="kept">
              {count("good") > 0 && <div><dt>{R.grades.good}</dt><dd>{tr(`${count("good")}장. 간격을 늘렸습니다.`, `${count("good")} card${count("good") === 1 ? "" : "s"}. The interval was made longer.`)}</dd></div>}
              {count("hard") > 0 && <div><dt>{R.grades.hard}</dt><dd>{tr(`${count("hard")}장. 같은 간격으로 다시 묻습니다.`, `${count("hard")} card${count("hard") === 1 ? "" : "s"}. Asked again at the same interval.`)}</dd></div>}
              {count("again") > 0 && <div><dt>{R.grades.again}</dt><dd>{tr(`${count("again")}장. 내일 다시 묻고, 그 개념의 학습 기록에 적어 두었습니다.`, `${count("again")} card${count("again") === 1 ? "" : "s"}. Asked again tomorrow, and noted in the study record of the concept.`)}</dd></div>}
              {soonest && <div><dt>{tr("다음 복습", "Next review")}</dt><dd>{tr(`${dayText(soonest)}(${awayText(due.on, soonest)})`, `${dayText(soonest)} (${awayText(due.on, soonest)})`)}</dd></div>}
            </dl>
            {missed.length > 0 && (
              <section className="again">
                <h3>{tr("다시 볼 카드", "Cards to look at again")}</h3>
                <p className="small">{tr("첫 답이 맞지 않았거나 일부만 맞은 카드입니다. 수업이 있으면 누르면 열립니다.", "Cards whose first answer was not correct, or only partly correct. If a card has a lesson, clicking it opens the lesson.")}</p>
                <ul>
                  {missed.map((o) => (
                    <li key={o.card.id}>
                      <button type="button" disabled={!o.card.lesson} onClick={() => o.card.lesson && go({ view: "lesson", path: o.card.lesson })}>
                        <span className="at">{o.card.conceptTitle} · {R.grades[o.grade]}</span>
                        <span className="what"><Inline text={o.card.q} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </Page>
    );
  }

  const card = due.cards[index]!;
  const outcome = outcomes[card.id] ?? null;
  const lastCard = index === total - 1;
  const onward = () => { if (lastCard) { setEnded(true); onChanged(); } else setIndex(index + 1); };
  return (
    <Page title={R.title} crumb={<><b>{card.bookTitle}</b><span>{index + 1} / {total}</span></>}
      foot={
        <>
          <p className="pos">
            <span className="dots" aria-hidden="true">{due.cards.map((c, i) => <i key={c.id} className={i === index ? "on" : i < index ? "past" : undefined} />)}</span>
            <span className="count">{index + 1} / {total}</span>
            <span className="why">{outcome ? "" : R.answerFirst}</span>
          </p>
          <button type="button" className="btn pri next" disabled={!outcome} onClick={onward}>{lastCard ? R.end : R.next}</button>
        </>
      }>
      <CardView key={card.id} card={card} on={due.on} tutor={tutor} question={questionOf(card)} outcome={outcome} go={go}
        onSettled={(o) => { setOutcomes((now) => ({ ...now, [card.id]: o })); onChanged(); }} />
    </Page>
  );
}
