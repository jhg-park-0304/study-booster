/**
 * A book's map: every concept, how deep it goes and how far the learner has got with it, in the book's order
 * or in the order of study. The learner changes a depth or the order here, and starts or asks for a lesson.
 */
import { useEffect, useState, type ReactNode } from "react";
import type { Jobs } from "../../app/jobs.ts";
import { Page } from "../../app/Page.tsx";
import type { Route } from "../../app/route.ts";
import { dayText, DEPTH, DEPTH_HINT } from "../../app/text.ts";
import { LessonAction } from "../../home/Home.tsx";
import { tr } from "../../lang.ts";
import { Inline, Segmented } from "../../lesson/view/text.tsx";
import { get, post } from "../../tutor/client.ts";
import type { Reached } from "../../tutor/protocol.ts";
import { pagesLabel } from "../markdown.ts";
import { DEPTHS, STUDIED, type BookMap, type Concept, type Depth } from "../schema.ts";
import { Known } from "./Known.tsx";

type Around = { lesson: string | null; reached?: Reached; cards: number; due: number; generating: boolean; /** Whether there is a study record of the concept. */ record?: boolean };
export type MapData = { map: BookMap; order: { slug: string; session: number }[]; concepts: Record<string, Around>; warnings: string[] };

const M = {
  byBook: tr("책 순서", "Book order"),
  byPlan: tr("공부 순서", "Study order"),
  states: { todo: tr("아직", "Not yet"), doing: tr("진행 중", "In progress"), done: tr("마침", "Done") } as const,
  noSaving: tr("저장하지 않는 실행이라 지도를 바꿀 수 없습니다.", "This run does not save, so the map cannot be changed."),
  failed: tr("지도를 바꾸지 못했습니다.", "Could not change the map."),
  fixed: tr("시작했거나 마친 개념은 공부 목록에서 뺄 수 없습니다.", "A concept you have started or finished cannot be taken out of the study list."),
  known: tr("이미 안다면 확인하기", "Already know this? Check it"),
};

const Mark = ({ concept }: { concept: Concept }) => {
  const state = concept.status?.state;
  if (state === "done") return <span className="cmark done" title={M.states.done}><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7.4l2.7 2.7L11 4.4" /></svg><span className="sr">{M.states.done}</span></span>;
  if (state === "doing") return <span className="cmark doing" title={M.states.doing}><i /><span className="sr">{M.states.doing}</span></span>;
  return <span className={state ? "cmark" : "cmark none"} aria-hidden="true"><i /></span>;
};

type Props = {
  book: string;
  /** The concept to bring into view: the one the learner chose in the list. */
  aim?: string;
  jobs: Jobs; tutor: boolean; saving: boolean;
  go: (to: Route) => void;
  /** The map changed: the list and the home screen show it too. */
  onChanged: () => void;
};

export function MapView({ book, aim, jobs, tutor, saving, go, onChanged }: Props) {
  const [view, setView] = useState<MapData | null>(null);
  const [missing, setMissing] = useState(false);
  const [by, setBy] = useState<"book" | "plan">("book");
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  /** The concept whose "I already know this" check is open. One at a time. */
  const [checking, setChecking] = useState<string | null>(null);
  const read = () => get<MapData>(`/api/map?book=${encodeURIComponent(book)}`).then(setView, () => setMissing(true));
  useEffect(() => { void read(); }, [book]);
  // A lesson that has just been written is there to start.
  const running = jobs.running?.id;
  useEffect(() => { if (!running && view) void read(); }, [running]);

  // The concept chosen in the list is in the book's order, so that is the order shown, with its row in the middle of the window.
  const loaded = view !== null;
  useEffect(() => {
    if (!aim || !loaded) return;
    setBy("book");
    const frame = requestAnimationFrame(() => document.getElementById(`concept-${aim}`)?.scrollIntoView({ block: "center" }));
    return () => cancelAnimationFrame(frame);
  }, [aim, loaded]);

  if (missing) return <Page title={tr("개념 지도", "Concept map")} fit><p className="formfail" role="alert">{tr("이 책의 지도를 읽지 못했습니다.", "Could not read this book's map.")}</p></Page>;
  if (!view) return <Page title={tr("개념 지도", "Concept map")} busy fit />;

  const { map, concepts } = view;
  const all = map.parts.flatMap((p) => p.chapters.flatMap((c) => c.concepts.map((concept) => ({ concept, chapter: c.number }))));
  const bySlug = new Map(all.map((c) => [c.concept.slug, c]));
  const studied = all.filter((c) => STUDIED.includes(c.concept.depth));
  const done = studied.filter((c) => c.concept.status?.state === "done").length;
  const change = (path: string, body: object) => {
    setBusy(true);
    setFailure("");
    post<MapData>(path, { book, ...body }).then(
      (next) => { setView(next); setBusy(false); onChanged(); },
      () => { setBusy(false); setFailure(saving ? M.failed : M.noSaving); },
    );
  };

  const row = (concept: Concept, chapter: number, extra?: ReactNode) => {
    const around = concepts[concept.slug]!;
    const on = STUDIED.includes(concept.depth);
    // A concept under way or finished stays in the plan: it can go between deep and skim, no further.
    const held = concept.status !== undefined && concept.status.state !== "todo";
    const reached = around.reached;
    const many = (map.book.sources?.length ?? 0) > 1;
    return (
      <li key={concept.slug} id={`concept-${concept.slug}`} className={["crow", !on && "off", aim === concept.slug && "aimed"].filter(Boolean).join(" ")}>
        <Mark concept={concept} />
        <div className="cwhat">
          <p className="ctitle">{concept.title}{by === "plan" && <span className="cch">{tr(`${chapter}장`, `Chapter ${chapter}`)}</span>}</p>
          <p className="cwhy">{concept.why}</p>
          {(concept.source || concept.status?.state === "done" || around.cards > 0 || (reached && !reached.finished)) && (
            <p className="cmeta">
              {[
                concept.source ? `${many ? `${concept.source.file} · ` : ""}${pagesLabel(concept.source)}` : "",
                concept.status?.state === "done" ? tr(`${dayText(concept.status.date)}에 마침${around.lesson ? "" : " (수업 없이)"}`, `Done on ${dayText(concept.status.date)}${around.lesson ? "" : " (without a lesson)"}`) : reached && !reached.finished ? tr(`${reached.at}/${reached.of} 화면`, `Screen ${reached.at} of ${reached.of}`) : "",
                around.cards > 0 ? tr(`복습 카드 ${around.cards}장${around.due > 0 ? ` (오늘 ${around.due}장)` : ""}`, `${around.cards} review card${around.cards === 1 ? "" : "s"}${around.due > 0 ? ` (${around.due} due today)` : ""}`) : "",
              ].filter(Boolean).join(" · ")}
            </p>
          )}
          {around.record && (
            <p className="cmeta"><button type="button" className="link" onClick={() => go({ view: "record", book, concept: concept.slug })}>{tr("학습 기록 보기", "See the study record")}</button></p>
          )}
          {tutor && saving && on && !held && !reached && !around.generating && checking !== concept.slug && (
            <p className="cmeta"><button type="button" className="link" onClick={() => setChecking(concept.slug)}>{M.known}</button></p>
          )}
        </div>
        <div className="cdo">
          <select className="depthsel" aria-label={tr(`${concept.title}: 깊이`, `${concept.title}: depth`)} value={concept.depth} disabled={busy || !saving} title={DEPTH_HINT[concept.depth]}
            onChange={(e) => change("/api/map/depth", { concept: concept.slug, depth: e.target.value as Depth })}>
            {DEPTHS.map((d) => <option key={d} value={d} disabled={held && !STUDIED.includes(d)}>{DEPTH[d]}</option>)}
          </select>
          {on && (around.lesson
            ? <button type="button" className="btn small" onClick={() => go({ view: "lesson", path: around.lesson! })}>{reached?.finished ? tr("다시 보기", "View again") : concept.status?.state === "done" && !reached ? tr("수업으로 다시", "As a lesson") : reached || concept.status?.state === "doing" ? tr("이어서", "Continue") : tr("시작", "Start")}</button>
            // A concept finished without a lesson (with the tutor skills) can have one written, to go through it again.
            : <LessonAction item={{ book, concept: concept.slug, lesson: null }} jobs={jobs} tutor={tutor} primary={false} onOpen={() => {}} compact />)}
          {extra}
        </div>
        {checking === concept.slug && (
          <Known book={book} concept={concept} busy={busy} onClose={() => setChecking(null)}
            onDepth={(depth) => { setChecking(null); change("/api/map/depth", { concept: concept.slug, depth }); }} />
        )}
      </li>
    );
  };

  return (
    <Page title={map.book.title} crumb={<><b>{map.book.author}</b><span>{tr(`공부할 개념 ${studied.length}개 중 ${done}개 마침`, `Concepts to study: ${done} of ${studied.length} done`)}</span></>} fit className="mapcol">
      <div className="maptop">
        <Segmented label={tr("보는 순서", "View order")} options={[{ id: "book", label: M.byBook }, { id: "plan", label: M.byPlan }]} value={by} onChange={setBy} />
        <p className="small">{tr("깊이는 개념마다 바꿀 수 있습니다.", "You can change the depth of each concept.")} {DEPTH.deep}: {DEPTH_HINT.deep}. {DEPTH.skim}: {DEPTH_HINT.skim}.</p>
      </div>
      {failure && <p className="formfail" role="alert">{failure}</p>}
      {view.warnings.length > 0 && <p className="small">{tr("지도에 확인할 점이 있습니다:", "The map has points to check:")} {view.warnings.join("; ")}</p>}

      {by === "book" ? map.parts.map((part, p) => (
        <section key={p} className="mpart">
          {part.title && <h2>{part.title}</h2>}
          {part.chapters.map((chapter) => (
            <section key={chapter.number} className="mch">
              <h3><span>{tr(`${chapter.number}장`, `Chapter ${chapter.number}`)}</span> {chapter.title}</h3>
              <ul className="clist">{chapter.concepts.map((concept) => row(concept, chapter.number))}</ul>
            </section>
          ))}
        </section>
      )) : (
        <>
          {map.plan.note && <p className="small">{map.plan.note}</p>}
          {map.plan.sessions.map((session, s) => (
            <section key={s} className="mch">
              <h3><span>{tr(`${s + 1}회차`, `Session ${s + 1}`)}</span>{session.also ? ` ${session.also}` : ""}</h3>
              <ul className="clist">
                {session.concepts.map((slug) => {
                  const found = bySlug.get(slug);
                  if (!found) return null;
                  const at = view.order.findIndex((o) => o.slug === slug);
                  return row(found.concept, found.chapter, (
                    <span className="movers">
                      <button type="button" className="tool" disabled={busy || !saving || at === 0} aria-label={tr(`${found.concept.title}: 앞으로`, `${found.concept.title}: move earlier`)} title={tr("앞으로", "Move earlier")} onClick={() => change("/api/map/move", { concept: slug, by: -1 })}>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 12.5v-9M4 7.5l4-4 4 4" /></svg>
                      </button>
                      <button type="button" className="tool" disabled={busy || !saving || at === view.order.length - 1} aria-label={tr(`${found.concept.title}: 뒤로`, `${found.concept.title}: move later`)} title={tr("뒤로", "Move later")} onClick={() => change("/api/map/move", { concept: slug, by: 1 })}>
                        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 3.5v9M4 8.5l4 4 4-4" /></svg>
                      </button>
                    </span>
                  ));
                })}
              </ul>
            </section>
          ))}
        </>
      )}

      <footer className="mnotes">
        <p><Inline text={map.book.edition} /></p>
        <p><Inline text={map.book.basis} /></p>
        {map.notes.map((note, i) => <p key={i}><Inline text={note} /></p>)}
        <p>{M.fixed}</p>
      </footer>
    </Page>
  );
}
