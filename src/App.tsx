import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { elapsed, PHASES, useJobs, type Job } from "./app/jobs.ts";
import { useRoute, type Route } from "./app/route.ts";
import { NewBook } from "./books/NewBook.tsx";
import { Home } from "./home/Home.tsx";
import { checkReferences, type Issue } from "./lesson/refs.ts";
import { lesson as lessonSchema, type Lesson } from "./lesson/schema.ts";
import { LessonView } from "./lesson/view/LessonView.tsx";
import { MapView } from "./map/view/MapView.tsx";
import { Review } from "./review/view/Review.tsx";
import type { Home as HomeData } from "./server/home.ts";
import { Settings } from "./settings/Settings.tsx";
import { appStatus, get, post, tutorFor } from "./tutor/client.ts";
import type { Reached, Status } from "./tutor/protocol.ts";
import { loadSaved, openSession, type Session } from "./tutor/session.ts";
import { TutorPane, type Where } from "./tutor/TutorPane.tsx";

type Entry = { path: string; title: string; chapter?: string; group: string; reached?: Reached };
type Loaded = { state: "loading" } | { state: "ready"; lesson: Lesson; session: Session; leftAt: string | null } | { state: "invalid"; issues: Issue[] };

/** Width of the docked list. The same number as --side-w in styles.css. */
const SIDE_WIDTH = 260;
/** From this window width the list sits beside the screen. Below it, the list opens over the screen. */
const DOCK_MIN = 900;
/** The lesson and its figure stand side by side once the room left for the two is at least this wide. */
const SPLIT_MIN = 1080;
/** Width of the docked tutor pane. The same number as --tutor-w in styles.css. */
const TUTOR_WIDTH = 360;
/** From this much room beside the list, the tutor pane sits beside the lesson. Below it, the pane opens over the lesson. */
const TUTOR_DOCK_MIN = 1120;
const LIST_KEY = "study-booster.lesson-list";

const onResize = (notify: () => void) => { addEventListener("resize", notify); return () => removeEventListener("resize", notify); };
const useWindowAtLeast = (width: number) => useSyncExternalStore(onResize, () => innerWidth >= width);

/** Reads a lesson file and holds it to the same checks as scripts/check-lesson.ts. */
async function load(path: string): Promise<{ state: "ready"; lesson: Lesson } | Extract<Loaded, { state: "invalid" }>> {
  const response = await fetch(`/lessons/${path}/lesson.json`);
  if (!response.ok) return { state: "invalid", issues: [{ path: "", message: `파일을 읽지 못했습니다 (${response.status})` }] };
  let data: unknown;
  try { data = await response.json(); } catch (e) { return { state: "invalid", issues: [{ path: "", message: `JSON이 아닙니다: ${(e as Error).message}` }] }; }
  const parsed = lessonSchema.safeParse(data);
  if (!parsed.success) return { state: "invalid", issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })) };
  // Whether a sandbox file exists is found out when the block fetches it.
  const issues = checkReferences(parsed.data, () => true);
  return issues.length ? { state: "invalid", issues } : { state: "ready", lesson: parsed.data };
}

const icon = (children: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const TutorIcon = () => icon(<path d="M10 3.25c-4 0-7 2.6-7 5.9 0 1.9 1 3.5 2.6 4.6l-.5 3 3.2-1.9c.55.1 1.1.15 1.7.15 4 0 7-2.6 7-5.85s-3-5.9-7-5.9z" />);
const ListIcon = () => icon(<><rect x="2.25" y="3.75" width="15.5" height="12.5" rx="3" /><path d="M7.5 3.75v12.5" /></>);
const TodayIcon = () => icon(<><rect x="3" y="4.25" width="14" height="12.5" rx="3" /><path d="M3 8.25h14M7 2.75v3M13 2.75v3" /></>);
const CardsIcon = () => icon(<><rect x="5.25" y="6.25" width="11.5" height="9.5" rx="2.5" /><path d="M3.25 12.5v-6a2.5 2.5 0 0 1 2.5-2.5h8" /></>);
const MapIcon = () => icon(<><circle cx="5" cy="5.5" r="1.75" /><circle cx="5" cy="14.5" r="1.75" /><circle cx="15" cy="10" r="1.75" /><path d="M6.75 5.5h3.5a3 3 0 0 1 3 3M6.75 14.5h3.5a3 3 0 0 0 3-3" /></>);
const PlusIcon = () => icon(<path d="M10 4.5v11M4.5 10h11" />);
const GearIcon = () => icon(<><circle cx="10" cy="10" r="2.5" /><path d="M10 2.75v2M10 15.25v2M2.75 10h2M15.25 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M4.9 15.1l1.4-1.4M13.7 6.3l1.4-1.4" /></>);
const DoneIcon = () => (
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7.4l2.7 2.7L11 4.4" /></svg>
);

/**
 * The window: the list of places (today, review, each book's map and lessons), a toolbar, the screen in view,
 * and beside a lesson the tutor pane. It opens on today; a lesson opens where the learner left it.
 */
export function App() {
  const [route, go] = useRoute();
  const path = route.view === "lesson" ? route.path : null;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [home, setHome] = useState<HomeData | null>(null);
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  // What the server can do. A lesson waits for the answer, because it decides whether the lesson opens where it was left.
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => { appStatus().then(setStatus); }, []);
  const engine = status?.engine ?? "off";
  // By value: the answer may arrive more than once, and a lesson that is open must not be read again for it.
  const ready = status !== null;
  const keeping = status?.saving ?? false;
  // Counts the times the open lesson was started again, so that it is read afresh.
  const [run, setRun] = useState(0);
  // Whether the last save got through. Said in the toolbar when it did not.
  const [unsaved, setUnsaved] = useState(false);
  const tutor = useMemo(() => (engine === "on" && path && /^(examples|books)\//.test(path) ? tutorFor(path) : null), [engine, path]);

  /** Reads again what the list and the home screen show: the lessons there are, and what is due and under way. */
  const refresh = useCallback(() => {
    fetch("/lessons/index.json").then((r) => r.json()).then(setEntries, () => {});
    get<HomeData>("/api/home").then(setHome, () => {});
  }, []);
  const jobs = useJobs(refresh);
  // Each screen outside a lesson starts from what is true now: a lesson finished or a card reviewed changes the others.
  const place = route.view === "lesson" ? "lesson" : route.view === "map" ? `map/${route.book}` : route.view;
  useEffect(() => { if (place !== "lesson") refresh(); }, [place, refresh]);
  useEffect(() => { if (place === "lesson") fetch("/lessons/index.json").then((r) => r.json()).then(setEntries, () => {}); }, [place]);

  // A lesson that finished being written while the window was on something else is announced in the toolbar.
  const watched = useRef<string | null>(null);
  const [written, setWritten] = useState<Job | null>(null);
  useEffect(() => {
    if (jobs.running) { watched.current = jobs.running.id; return; }
    const ended = jobs.list.find((j) => j.id === watched.current);
    if (!ended) return;
    watched.current = null;
    if (ended.state === "cancelled") return;
    setWritten(ended);
    if (document.visibilityState === "hidden" && "Notification" in window && Notification.permission === "granted") {
      new Notification("Study Booster", { body: ended.state === "done" ? `‘${ended.title}’ 수업이 준비됐습니다.` : `‘${ended.title}’ 수업을 만들지 못했습니다.` });
    }
  }, [jobs.running, jobs.list]);
  useEffect(() => { if (written && path === `books/${written.book}/${written.concept}`) setWritten(null); }, [written, path]);

  // Beside the screen the list stays as the learner left it. Over the screen it opens only while it is being used.
  const dockable = useWindowAtLeast(DOCK_MIN);
  const [kept, setKept] = useState(() => localStorage.getItem(LIST_KEY) !== "closed");
  const [drawer, setDrawer] = useState(false);
  const listOpen = dockable ? kept : drawer;
  const docked = dockable && kept;
  // The tutor pane starts shut every time: an empty pane takes room from the lesson and says nothing. It belongs to lessons.
  const [tutorWanted, setTutorOpen] = useState(false);
  const tutorOpen = tutorWanted && path !== null && engine !== "off";
  const tutorDocked = useWindowAtLeast(TUTOR_DOCK_MIN + (docked ? SIDE_WIDTH : 0)) && tutorOpen;
  const [where, setWhere] = useState<Where | null>(null);
  const split = useWindowAtLeast(SPLIT_MIN + (docked ? SIDE_WIDTH : 0) + (tutorDocked ? TUTOR_WIDTH : 0));
  const tutorToggle = useRef<HTMLButtonElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);

  const setList = useCallback((open: boolean) => {
    if (innerWidth >= DOCK_MIN) { setKept(open); localStorage.setItem(LIST_KEY, open ? "open" : "closed"); }
    else setDrawer(open);
  }, []);
  // Besides the toolbar buttons: ⌘B or Ctrl+B for the list, ⌘J or Ctrl+J for the tutor, and Escape closes whichever lies over the screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const chord = (e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey;
      if (chord && e.key.toLowerCase() === "b") { e.preventDefault(); setList(!listOpen); }
      else if (chord && e.key.toLowerCase() === "j" && engine !== "off" && path) { e.preventDefault(); setTutorOpen(!tutorOpen); if (tutorOpen) tutorToggle.current?.focus(); }
      else if (e.key === "Escape" && drawer && !dockable) { setDrawer(false); toggle.current?.focus(); }
      else if (e.key === "Escape" && tutorOpen && !tutorDocked) { setTutorOpen(false); tutorToggle.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [listOpen, drawer, dockable, setList, engine, tutorOpen, tutorDocked, path]);
  // A list opened over the screen takes the keyboard to the place in view.
  useEffect(() => {
    if (drawer && !dockable) (list.current?.querySelector<HTMLElement>("[aria-current]") ?? list.current?.querySelector<HTMLElement>("button"))?.focus();
  }, [drawer, dockable]);

  useEffect(() => {
    if (!path || !ready) return;
    let live = true;
    let session: Session | undefined;
    setLoaded({ state: "loading" });
    setUnsaved(false);
    const saving = keeping && /^(examples|books)\//.test(path);
    Promise.all([load(path), saving ? loadSaved(path) : { state: null, finish: null, startAt: null, updatedAt: null }]).then(([result, saved]) => {
      if (!live) return;
      if (result.state !== "ready") return setLoaded(result);
      session = openSession(path, result.lesson, saved, saving, {
        onReached: (reached) => setEntries((now) => now.map((e) => (e.path === path ? { ...e, reached } : e))),
        onSaved: (ok) => setUnsaved(!ok),
      });
      setLoaded({ state: "ready", lesson: result.lesson, session, leftAt: saved.updatedAt });
      if (saving && path.startsWith("books/")) post("/api/opened", { lesson: path }).catch(() => {});
    });
    // What is not saved yet goes out when the window is hidden or closed, and when another screen is opened.
    const flush = () => session?.flush();
    addEventListener("pagehide", flush);
    const onHidden = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHidden);
    return () => { live = false; flush(); removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onHidden); };
  }, [path, ready, keeping, run]);
  const session = path && loaded.state === "ready" ? loaded.session : null;
  const restart = useCallback(async () => {
    await session?.restart();
    setEntries((now) => now.map((e) => (e.path === path ? { ...e, reached: undefined } : e)));
    setRun((n) => n + 1);
    scrollTo(0, 0);
  }, [session, path]);

  // The books in the list: those with a map, and any that only have lessons.
  const books = useMemo(() => {
    const known = new Map<string, { slug: string; title: string; done?: number; studied?: number }>();
    for (const b of home?.books ?? []) known.set(b.slug, { slug: b.slug, title: b.title, done: b.done, studied: b.studied });
    for (const e of entries) {
      const slug = /^books\/([^/]+)\//.exec(e.path)?.[1];
      if (slug && !known.has(slug)) known.set(slug, { slug, title: e.group });
    }
    return [...known.values()];
  }, [home, entries]);
  const examples = entries.filter((e) => e.path.startsWith("examples/"));
  const current = entries.find((e) => e.path === path);
  // Two lessons can carry the same title (a regenerated one, an example), so the folder name tells them apart.
  const repeated = new Set(entries.filter((e, i) => entries.some((o, k) => k !== i && o.title === e.title)).map((e) => e.path));
  const overlay = listOpen && !dockable;
  const tutorOver = tutorOpen && !tutorDocked;
  const to = (next: Route) => { go(next); setDrawer(false); };
  const here = route.view === "home" ? "오늘" : route.view === "review" ? "복습" : route.view === "new-book" ? "책 추가" : route.view === "settings" ? "설정"
    : route.view === "map" ? (books.find((b) => b.slug === route.book)?.title ?? "개념 지도") : (current?.group ?? "Study Booster");

  const lessonRow = (e: Entry) => (
    <li key={e.path}>
      <button type="button" aria-current={e.path === path ? "page" : undefined} onClick={() => to({ view: "lesson", path: e.path })}>
        {e.chapter && <span className="ch">{e.chapter}</span>}
        <span className="name">{e.title}{repeated.has(e.path) && <small>{e.path.split("/").at(-1)}</small>}</span>
        {e.reached && (e.reached.finished
          ? <span className="reach done"><DoneIcon /><span className="sr">마친 수업</span></span>
          : <span className="reach"><span className="sr">진행 </span>{e.reached.at}/{e.reached.of}</span>)}
      </button>
    </li>
  );
  const placeRow = (label: string, glyph: ReactNode, target: Route, on: boolean, extra?: ReactNode) => (
    <li>
      <button type="button" className="place" aria-current={on ? "page" : undefined} onClick={() => to(target)}>
        <span className="glyph">{glyph}</span><span className="name">{label}</span>{extra}
      </button>
    </li>
  );

  return (
    <div className={["app", docked && "docked", tutorDocked && "tutored"].filter(Boolean).join(" ")}>
      {listOpen && (
        <nav className="side" id="lesson-list" aria-label="목록" ref={list}>
          <p className="brand">Study Booster</p>
          <ul className="files">
            {placeRow("오늘", <TodayIcon />, { view: "home" }, route.view === "home")}
            {placeRow("복습", <CardsIcon />, { view: "review" }, route.view === "review",
              home && home.due.count > 0 ? <span className="reach due"><span className="sr">오늘 복습할 카드 </span>{home.due.count}</span> : undefined)}
          </ul>
          {books.map((book) => (
            <section key={book.slug}>
              <h2>{book.title}</h2>
              <ul className="files">
                {placeRow("개념 지도", <MapIcon />, { view: "map", book: book.slug }, route.view === "map" && route.book === book.slug,
                  book.studied ? <span className="reach"><span className="sr">마친 개념 </span>{book.done}/{book.studied}</span> : undefined)}
                {entries.filter((e) => e.path.startsWith(`books/${book.slug}/`)).map(lessonRow)}
              </ul>
            </section>
          ))}
          {examples.length > 0 && (
            <section>
              <h2>예시</h2>
              <ul className="files">{examples.map(lessonRow)}</ul>
            </section>
          )}
          <section>
            <ul className="files">
              {placeRow("책 추가", <PlusIcon />, { view: "new-book" }, route.view === "new-book")}
              {placeRow("설정", <GearIcon />, { view: "settings" }, route.view === "settings")}
            </ul>
          </section>
        </nav>
      )}
      {overlay && <button type="button" className="scrim" aria-label="목록 닫기" onClick={() => setDrawer(false)} />}
      {tutorOver && <button type="button" className="scrim" aria-label="튜터 닫기" onClick={() => setTutorOpen(false)} />}
      <div className="frame">
        <header className="bar">
          <button type="button" className="tool" ref={toggle} aria-controls="lesson-list" aria-expanded={listOpen}
            aria-label={listOpen ? "목록 숨기기" : "목록 보이기"} title={`${listOpen ? "목록 숨기기" : "목록 보이기"} (⌘B)`}
            onClick={() => setList(!listOpen)}>
            <ListIcon />
          </button>
          <p className="where">{here}</p>
          <div className="notes">
            {unsaved && path && <p className="unsaved" role="status">진행 상태를 저장하지 못했습니다</p>}
            {jobs.running && (
              <button type="button" className="jobnote" title="수업을 쓰고 있습니다. 누르면 이 책의 지도로 갑니다" onClick={() => to({ view: "map", book: jobs.running!.book })}>
                <span className="dots3" aria-hidden="true"><i /><i /><i /></span>
                <span>‘{jobs.running.title}’ · {PHASES[jobs.running.phase]} · {elapsed(jobs.running)}</span>
              </button>
            )}
            {!jobs.running && written && (
              written.state === "done"
                ? <button type="button" className="jobnote ready" onClick={() => { to({ view: "lesson", path: `books/${written.book}/${written.concept}` }); setWritten(null); }}><span>‘{written.title}’ 수업이 준비됐습니다 · 열기</span></button>
                : <button type="button" className="jobnote failed" onClick={() => { to({ view: "map", book: written.book }); setWritten(null); }}><span>‘{written.title}’ 수업을 만들지 못했습니다</span></button>
            )}
          </div>
          {engine !== "off" && path && (
            <button type="button" className="tool named" ref={tutorToggle} aria-controls="tutor-pane" aria-expanded={tutorOpen}
              title={`${tutorOpen ? "튜터 닫기" : "튜터에게 묻기"} (⌘J)`} onClick={() => setTutorOpen(!tutorOpen)}>
              <TutorIcon /><span>튜터</span>
            </button>
          )}
        </header>
        {route.view === "home" && <Home home={home} jobs={jobs} go={to} refresh={refresh} status={status} />}
        {route.view === "review" && <Review tutor={engine === "on"} saving={keeping} ready={ready} go={to} onChanged={refresh} />}
        {route.view === "map" && <MapView key={route.book} book={route.book} jobs={jobs} tutor={engine === "on"} saving={keeping} go={to} onChanged={refresh} />}
        {route.view === "new-book" && <NewBook status={status} go={to} onCreated={refresh} />}
        {route.view === "settings" && <Settings status={status} onChanged={refresh} />}
        {path && loaded.state === "ready" && (
          <LessonView key={loaded.session.key} lesson={loaded.lesson} base={`/lessons/${path}`} session={loaded.session} split={split} tutor={tutor} onWhere={setWhere} onRestart={restart}
            leftAt={loaded.leftAt} onLeave={() => to({ view: "home" })} revealAll={new URLSearchParams(location.search).get("reveal") === "all"} />
        )}
        {path && loaded.state === "invalid" && (
          <div className="problems" role="alert">
            <b>이 수업 파일은 규격에 맞지 않아 열 수 없습니다.</b>
            <ul>{loaded.issues.map((i, k) => <li key={k}><code>{i.path || "(파일)"}</code> {i.message}</li>)}</ul>
          </div>
        )}
      </div>
      {engine !== "off" && path && <TutorPane key={session?.key ?? "none"} tutor={session ? tutor : null} session={session} engine={engine} where={where} open={tutorOpen} onClose={() => { setTutorOpen(false); tutorToggle.current?.focus(); }} />}
    </div>
  );
}
