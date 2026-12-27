import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Inline } from "../lesson/view/text.tsx";
import { tr } from "../lang.ts";
import type { Status, Tutor } from "./protocol.ts";
import type { Session } from "./session.ts";

/** The screen the learner is on, and which of its questions they have answered. */
export type Where = { step: string; title: string; answered: string[] };

type Turn = { question: string; reply: string | null };
type Props = {
  tutor: Tutor | null; engine: Status["engine"]; where: Where | null;
  /** The sitting the questions belong to. They are kept with it, and come back when the lesson is opened again. */
  session: Session | null;
  open: boolean; onClose: () => void;
};

const T = {
  title: tr("튜터", "Tutor"),
  close: tr("튜터 닫기", "Close tutor"),
  empty: tr("수업 중에 막히는 것을 물어보세요. 지금 보는 화면을 알고 답합니다. 아직 답하지 않은 질문의 정답은 말해 주지 않습니다.", "Ask about anything you get stuck on during the lesson. The tutor answers knowing the screen you are on. It will not tell you the answer to a question you have not answered yet."),
  missing: tr("Claude Code를 찾지 못했습니다. 설치하고 로그인한 뒤 이 창을 새로 고쳐 주세요.", "Claude Code was not found. Install it and sign in, then reload this window."),
  signedOut: tr("Claude Code에 로그인되어 있지 않습니다. 터미널에서 claude를 실행해 로그인한 뒤 이 창을 새로 고쳐 주세요.", "You are not signed in to Claude Code. Run claude in a terminal to sign in, then reload this window."),
  off: tr("지금은 튜터가 꺼져 있습니다.", "The tutor is off right now."),
  placeholder: tr("이 화면에 대해 물어보기", "Ask about this screen"),
  send: tr("보내기", "Send"),
  thinking: tr("튜터가 생각하고 있습니다", "The tutor is thinking"),
  at: tr("지금 화면", "Current screen"),
  /** How many earlier exchanges go along with a question. The server takes no more. */
  memory: 6,
};

const SendIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14.5v-11M4.5 8L9 3.5 13.5 8" /></svg>
);
const CloseIcon = () => (
  <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M4.5 4.5l9 9M13.5 4.5l-9 9" /></svg>
);

/**
 * Where the learner asks the tutor anything while a lesson is open. It answers knowing the screen in view and
 * does not move the lesson. The conversation is kept with the lesson's progress; closing the pane keeps it.
 */
export function TutorPane({ tutor, engine, where, session, open, onClose }: Props) {
  const [turns, setTurns] = useState<Turn[]>(() => session?.state.asked.map(({ question, reply }) => ({ question, reply })) ?? []);
  const [text, setText] = useState("");
  const [failure, setFailure] = useState("");
  const pending = turns.at(-1)?.reply === null;
  const box = useRef<HTMLTextAreaElement>(null);
  const talk = useRef<HTMLDivElement>(null);
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);
  useEffect(() => { if (open) box.current?.focus({ preventScroll: true }); }, [open]);
  // The newest words stay in view.
  useLayoutEffect(() => { talk.current?.scrollTo({ top: talk.current.scrollHeight }); }, [turns, failure, open]);
  // The box grows with what is typed, up to a few lines.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text, open]);

  const send = () => {
    const question = text.trim();
    if (!question || pending || !tutor || !where) return;
    const earlier = turns.flatMap((t) => (t.reply ? [{ question: t.question, reply: t.reply }] : [])).slice(-T.memory);
    setTurns([...turns, { question, reply: null }]);
    setText("");
    setFailure("");
    call.current = new AbortController();
    tutor.ask({ step: where.step, answered: where.answered, question, earlier }, call.current.signal).then(
      (reply) => {
        setTurns((now) => now.map((t, i) => (i === now.length - 1 ? { ...t, reply } : t)));
        session?.asked({ step: where.step, question, reply });
      },
      (e: Error) => {
        if (e.name === "AbortError") return;
        // A question that got no answer goes back into the box.
        setTurns((now) => now.slice(0, -1));
        setText(question);
        setFailure(e.message);
      },
    );
  };

  return (
    <aside className="tutor" id="tutor-pane" aria-label={T.title} hidden={!open}>
      <header className="tutorhead">
        <h2>{T.title}</h2>
        <button type="button" className="tool" aria-label={T.close} title={`${T.close} (⌘J)`} onClick={onClose}><CloseIcon /></button>
      </header>
      <div className="talk" ref={talk} aria-live="polite">
        {turns.length === 0 && <p className="talkempty">{tutor ? T.empty : engine === "missing" ? T.missing : engine === "signed-out" ? T.signedOut : T.off}</p>}
        {turns.map((t, i) => (
          <div key={i} className="ask">
            <p className="mine">{t.question}</p>
            {t.reply === null
              ? <p className="reading" role="status">{T.thinking}<span className="dots3" aria-hidden="true"><i /><i /><i /></span></p>
              : <div className="said">{t.reply.split(/\n{2,}/).map((para, k) => <p key={k}><Inline text={para} /></p>)}</div>}
          </div>
        ))}
        {failure && <p className="talkfail" role="alert">{failure}</p>}
      </div>
      {tutor && (
        <form className="askbox" onSubmit={(e) => { e.preventDefault(); send(); }}>
          {where && <p className="askat"><span>{T.at}</span> {where.title}</p>}
          <div className="askrow">
            <textarea ref={box} rows={1} value={text} placeholder={T.placeholder} aria-label={T.placeholder} maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              // Enter sends; Shift+Enter starts a new line. While Korean is being composed, Enter belongs to the input method.
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }} />
            <button type="submit" className="btn pri sendbtn" disabled={text.trim() === "" || pending} aria-label={T.send} title={`${T.send} (↩)`}><SendIcon /></button>
          </div>
        </form>
      )}
    </aside>
  );
}
