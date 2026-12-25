import { useEffect, useState } from "react";
import { elapsed, PHASES, type Jobs } from "../app/jobs.ts";
import type { Route } from "../app/route.ts";
import { awayText, dayText, DEPTH, STAGE_NAMES, weekdayText } from "../app/text.ts";
import type { Home as HomeData, Upcoming } from "../server/home.ts";
import { ProfileSetup } from "../settings/ProfileSetup.tsx";
import type { Status } from "../tutor/protocol.ts";
import { Page } from "../app/Page.tsx";

type Props = {
  home: HomeData | null; jobs: Jobs; go: (to: Route) => void; refresh: () => void;
  /** What the server can do: whether Claude Code is there to write and grade, and whether anything is kept. */
  status: Status | null;
};

/** What starts or stands in for the lesson of the next concept: open it, have it written, or how the writing is going. */
export function LessonAction({ item, jobs, tutor, primary, onOpen, compact = false }: { item: Pick<Upcoming, "book" | "concept" | "lesson">; jobs: Jobs; tutor: boolean; primary: boolean; onOpen: () => void; /** In a row of a list: a small button, and a failure said in the button's title. */ compact?: boolean }) {
  const job = jobs.of(item.book, item.concept);
  const [failure, setFailure] = useState("");
  // The minutes shown move on while the job runs.
  const [, tick] = useState(0);
  useEffect(() => {
    if (job?.state !== "running") return;
    const timer = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(timer);
  }, [job?.state]);
  const start = () => { setFailure(""); jobs.start(item.book, item.concept).catch((e: Error) => setFailure(e.message)); };
  const size = compact ? " small" : "";

  if (item.lesson) return <button type="button" className={`btn${primary ? " pri" : ""}${size}`} onClick={onOpen}>시작</button>;
  if (job?.state === "running") {
    return (
      <div className={compact ? "making compact" : "making"} role="status">
        <p><span className="dots3" aria-hidden="true"><i /><i /><i /></span>{compact ? `쓰는 중 · ${elapsed(job)}` : `${PHASES[job.phase]} · ${elapsed(job)}`}</p>
        <button type="button" className={`btn ghost${size}`} onClick={() => void jobs.cancel(job.id)}>취소</button>
      </div>
    );
  }
  const other = jobs.running;
  const failed = job?.state === "failed" ? `수업을 만들지 못했습니다. ${job.error ?? ""}` : failure;
  if (compact) {
    return <button type="button" className="btn small ghost" disabled={!tutor || other !== undefined} onClick={start}
      title={!tutor ? "Claude Code가 있어야 수업을 만들 수 있습니다." : other ? `다른 수업(${other.title})을 쓰고 있습니다.` : failed || "튜터가 수업을 씁니다. 20분쯤 걸립니다."}>{failed ? "다시 만들기" : "수업 만들기"}</button>;
  }
  return (
    <div className="making">
      {failed && <p className="formfail" role="alert">{failed}</p>}
      {!tutor ? <p>Claude Code가 있어야 수업을 만들 수 있습니다.</p>
        : other ? <p>다른 수업({other.title})을 쓰고 있습니다. 끝나면 만들 수 있습니다.</p>
        : <button type="button" className={primary ? "btn pri" : "btn"} onClick={start}>{job?.state === "failed" ? "다시 만들기" : "수업 만들기"}</button>}
    </div>
  );
}

/** The first screen: today's review, what is under way, and what comes next, in that order. */
export function Home({ home, jobs, go, refresh, status }: Props) {
  // A new concept asked for while cards are due: the review is offered first.
  const [asking, setAsking] = useState<string | null>(null);
  if (!home) return <Page title="오늘" fit busy />;
  const tutor = status?.engine === "on";
  const { due, under, next, week } = home;
  // One filled button on the screen: the first thing to do. On the first run that is the profile.
  const lead = !home.profile && status?.saving ? "setup" : due.count > 0 ? "review" : under.length ? "under" : "next";
  const open = (path: string) => go({ view: "lesson", path });

  return (
    <Page title="오늘" crumb={`${dayText(home.on)} ${weekdayText(home.on)}`} fit className="home">
            {(status?.engine === "missing" || status?.engine === "signed-out") && (
              <div className="notice" role="status">
                <b>{status.engine === "missing" ? "Claude Code를 찾지 못했습니다." : "Claude Code에 로그인되어 있지 않습니다."}</b>
                <p>
                  수업을 만들고 답을 읽는 일은 이 컴퓨터의 Claude Code가 합니다.{" "}
                  {status.engine === "missing" ? "설치하고 로그인한 뒤" : <>터미널에서 <code>claude</code>를 실행해 로그인한 뒤</>} 이 창을 새로 고쳐 주세요.
                  그 전에도 이미 있는 수업과 복습은 스스로 확인하는 방식으로 할 수 있습니다.
                </p>
              </div>
            )}
            {status && !status.saving && <p className="notice" role="status">저장하지 않는 실행입니다. 진행 상태와 복습 일정은 바뀌지 않습니다.</p>}
            {!home.profile && status?.saving && <ProfileSetup onDone={refresh} />}

            <section className="hsec" aria-labelledby="h-review">
              <p className="hlabel" id="h-review">복습</p>
              {due.count > 0 ? (
                <div className="hrow">
                  <div>
                    <p className="hbig"><b>{due.count}</b>장</p>
                    <p className="hnote">오늘 복습할 카드입니다. 개념 {due.concepts}개에서 나왔고, 새 개념보다 먼저 합니다.</p>
                  </div>
                  <button type="button" className={lead === "review" ? "btn pri" : "btn"} onClick={() => go({ view: "review" })}>복습 시작</button>
                </div>
              ) : (
                <p className="hquiet">
                  오늘 복습할 카드는 없습니다.{" "}
                  {due.next ? `다음 복습은 ${dayText(due.next.date)}(${awayText(home.on, due.next.date)}), ${due.next.count}장입니다.` : due.total === 0 ? "수업을 마무리하면 복습 카드가 생깁니다." : ""}
                </p>
              )}
            </section>

            {under.length > 0 && (
              <section className="hsec" aria-labelledby="h-under">
                <p className="hlabel" id="h-under">이어서 하기</p>
                <ul className="hlist">
                  {under.map((u) => (
                    <li key={u.path} className="hrow">
                      <div>
                        <p className="htitle">{u.title}</p>
                        <p className="hmeta">{u.bookTitle}{u.chapter ? ` ${u.chapter}장` : ""} · {u.stage}단계 {STAGE_NAMES[u.stage]} · {u.at}/{u.of}</p>
                        <span className="hbar" aria-hidden="true"><span style={{ transform: `scaleX(${(u.at - 1) / u.of})` }} /></span>
                      </div>
                      <button type="button" className={lead === "under" && u === under[0] ? "btn pri" : "btn"} onClick={() => open(u.path)}>이어서</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="hsec" aria-labelledby="h-next">
              <p className="hlabel" id="h-next">다음 개념</p>
              {next.length > 0 ? (
                <ul className="hlist">
                  {next.map((n) => (
                    <li key={`${n.book}/${n.concept}`} className="hrow">
                      <div>
                        <p className="htitle">{n.title}<span className="depth">{DEPTH[n.depth]}</span></p>
                        <p className="hmeta">{n.bookTitle} {n.chapter}장 · <button type="button" className="link" onClick={() => go({ view: "map", book: n.book })}>지도 보기</button></p>
                        <p className="hnote">{n.why}</p>
                        {!n.lesson && tutor && !jobs.of(n.book, n.concept) && <p className="hnote">아직 수업이 없습니다. 튜터가 쓰는 데 20분쯤 걸리고, 그동안 복습이나 다른 수업을 할 수 있습니다.</p>}
                      </div>
                      {asking === n.concept && n.lesson ? (
                        <div className="making" role="group" aria-label="복습이 먼저입니다">
                          <p>복습할 카드가 {due.count}장 있습니다.</p>
                          <div className="row">
                            <button type="button" className="btn pri" onClick={() => go({ view: "review" })}>복습 먼저</button>
                            <button type="button" className="btn" onClick={() => open(n.lesson!)}>그래도 시작</button>
                          </div>
                        </div>
                      ) : (
                        <LessonAction item={n} jobs={jobs} tutor={tutor} primary={lead === "next" && n === next[0]}
                          onOpen={() => (due.count > 0 ? setAsking(n.concept) : open(n.lesson!))} />
                      )}
                    </li>
                  ))}
                </ul>
              ) : home.books.length === 0 ? (
                <div className="hrow">
                  <p className="hquiet">아직 책이 없습니다. 공부할 책을 추가하면 튜터가 개념 지도를 만듭니다.</p>
                  <button type="button" className={lead === "next" ? "btn pri" : "btn"} onClick={() => go({ view: "new-book" })}>책 추가</button>
                </div>
              ) : <p className="hquiet">지도에 남은 개념이 없습니다. 지도에서 깊이를 바꾸거나 책을 추가할 수 있습니다.</p>}
            </section>

            {week.lessons + week.reviews > 0 && (
              <p className="hweek">지난 7일 · 마친 수업 {week.lessons}개 · 복습 {week.reviews}장{week.reviews > 0 ? ` (제때 ${week.onTime}장)` : ""}</p>
            )}
    </Page>
  );
}
