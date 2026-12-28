import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { agreeOnLanguage } from "./app/language.ts";
import { elapsed, PHASES, useJobs, type Job } from "./app/jobs.ts";
import { useRoute, type Route } from "./app/route.ts";
import { Side, type Entry } from "./app/Side.tsx";
import { NewBook } from "./books/NewBook.tsx";
import { Home } from "./home/Home.tsx";
import { tr } from "./lang.ts";
import { checkReferences, type Issue } from "./lesson/refs.ts";
import { lesson as lessonSchema, type Lesson } from "./lesson/schema.ts";
import { LessonView } from "./lesson/view/LessonView.tsx";
import { MapView, type MapData } from "./map/view/MapView.tsx";
import { RecordView } from "./record/RecordView.tsx";
import { Review } from "./review/view/Review.tsx";
import type { Home as HomeData } from "./server/home.ts";
import { Settings } from "./settings/Settings.tsx";
import { appStatus, get, post, tutorFor } from "./tutor/client.ts";
import type { Status } from "./tutor/protocol.ts";
import { loadSaved, openSession, type Session } from "./tutor/session.ts";
import { TutorPane, type Where } from "./tutor/TutorPane.tsx";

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
  if (!response.ok) return { state: "invalid", issues: [{ path: "", message: tr(`파일을 읽지 못했습니다 (${response.status})`, `Could not read the file (${response.status})`) }] };
  let data: unknown;
  try { data = await response.json(); } catch (e) { return { state: "invalid", issues: [{ path: "", message: tr(`JSON이 아닙니다: ${(e as Error).message}`, `Not JSON: ${(e as Error).message}`) }] }; }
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
const ReloadIcon = () => icon(<><path d="M17.7 4.4v4.2h-4.2" /><path d="M15.94 12.1a6.3 6.3 0 1 1-1.48-6.55L17.7 8.6" /></>);
const ListIcon = () => icon(<><rect x="2.25" y="3.75" width="15.5" height="12.5" rx="3" /><path d="M7.5 3.75v12.5" /></>);

/**
 * The window: the list of places (today, review, each book's map and lessons), a toolbar, the screen in view,
 * and beside a lesson the tutor pane. It opens on today; a lesson opens where the learner left it.
 */
export function App() {
  const [route, go] = useRoute();
  const path = route.view === "lesson" ? route.path : null;
  const [entries, setEntries] = useState<Entry[]>([]);
  const [home, setHome] = useState<HomeData | null>(null);
  const [trees, setTrees] = useState<Record<string, MapData>>({});
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  // What the server can do. A lesson waits for the answer, because it decides whether the lesson opens where it was left.
  const [status, setStatus] = useState<Status | null>(null);
  useEffect(() => { appStatus().then((s) => { setStatus(s); void agreeOnLanguage(s); }); }, []);
  const engine = status?.engine ?? "off";
  // By value: the answer may arrive more than once, and a lesson that is open must not be read again for it.
  const ready = status !== null;
  const keeping = status?.saving ?? false;
  // Counts the times the open lesson was started again, so that it is read afresh.
  const [run, setRun] = useState(0);
  // Whether the last save got through. Said in the toolbar when it did not.
  const [unsaved, setUnsaved] = useState(false);
  const tutor = useMemo(() => (engine === "on" && path && /^(examples|books)\//.test(path) ? tutorFor(path) : null), [engine, path]);

  /** Reads again what the list and the home screen show: the lessons there are, what is due and under way, and each book's map. */
  const refresh = useCallback(() => {
    fetch("/lessons/index.json").then((r) => r.json()).then(setEntries, () => {});
    get<HomeData>("/api/home").then(async (next) => {
      setHome(next);
      const maps = await Promise.all(next.books.map((b) => get<MapData>(`/api/map?book=${encodeURIComponent(b.slug)}`).then((map) => [b.slug, map] as const, () => null)));
      setTrees(Object.fromEntries(maps.filter((m) => m !== null)));
    }, () => {});
  }, []);
  const jobs = useJobs(refresh);
  // Each screen starts from what is true now: a lesson finished or a card reviewed changes the others, and the list beside them.
  const place = route.view === "lesson" ? "lesson" : route.view === "map" || route.view === "record" ? `map/${route.book}` : route.view;
  useEffect(() => { refresh(); }, [place, refresh]);
  // And when the window is come back to: lessons are written and cards fall due while it is in the background.
  useEffect(() => {
    const onShown = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onShown);
    return () => document.removeEventListener("visibilitychange", onShown);
  }, [refresh]);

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
      new Notification("Study Booster", { body: ended.state === "done" ? tr(`‘${ended.title}’ 수업이 준비됐습니다.`, `The lesson ‘${ended.title}’ is ready.`) : tr(`‘${ended.title}’ 수업을 만들지 못했습니다.`, `Could not create the lesson ‘${ended.title}’.`) });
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
      // Opened means seen: a window in the background that reads the lesson again says so only once it is looked at.
      if (saving && path.startsWith("books/")) {
        if (document.visibilityState === "visible") post("/api/opened", { lesson: path }).catch(() => {});
        else document.addEventListener("visibilitychange", onSeen);
      }
    });
    const onSeen = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", onSeen);
      post("/api/opened", { lesson: path }).catch(() => {});
    };
    // What is not saved yet goes out when the window is hidden or closed, and when another screen is opened.
    const flush = () => session?.flush();
    addEventListener("pagehide", flush);
    const onHidden = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onHidden);
    return () => { live = false; flush(); removeEventListener("pagehide", flush); document.removeEventListener("visibilitychange", onHidden); document.removeEventListener("visibilitychange", onSeen); };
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
  const current = entries.find((e) => e.path === path);
  const overlay = listOpen && !dockable;
  const tutorOver = tutorOpen && !tutorDocked;
  const to = (next: Route) => { go(next); setDrawer(false); };
  const here = route.view === "home" ? tr("오늘", "Today") : route.view === "review" ? tr("복습", "Review") : route.view === "new-book" ? tr("책 추가", "Add book") : route.view === "settings" ? tr("설정", "Settings")
    : route.view === "map" || route.view === "record" ? (books.find((b) => b.slug === route.book)?.title ?? tr("개념 지도", "Concept map")) : (current?.group ?? "Study Booster");

  return (
    <div className={["app", docked && "docked", tutorDocked && "tutored"].filter(Boolean).join(" ")}>
      {listOpen && <Side route={route} to={to} home={home} entries={entries} books={books} trees={trees} jobs={jobs} list={list} />}
      {overlay && <button type="button" className="scrim" aria-label={tr("목록 닫기", "Close sidebar")} onClick={() => setDrawer(false)} />}
      {tutorOver && <button type="button" className="scrim" aria-label={tr("튜터 닫기", "Close tutor")} onClick={() => setTutorOpen(false)} />}
      <div className="frame">
        <header className="bar">
          <button type="button" className="tool" ref={toggle} aria-controls="lesson-list" aria-expanded={listOpen}
            aria-label={listOpen ? tr("목록 숨기기", "Hide sidebar") : tr("목록 보이기", "Show sidebar")} title={`${listOpen ? tr("목록 숨기기", "Hide sidebar") : tr("목록 보이기", "Show sidebar")} (⌘B)`}
            onClick={() => setList(!listOpen)}>
            <ListIcon />
          </button>
          <p className="where">{here}</p>
          <div className="notes">
            {unsaved && path && <p className="unsaved" role="status">{tr("진행 상태를 저장하지 못했습니다", "Could not save your progress")}</p>}
            {jobs.running && (
              <button type="button" className="jobnote" title={tr("수업을 쓰고 있습니다. 누르면 이 책의 지도로 갑니다", "Writing the lesson. Click to go to this book's map")} onClick={() => to({ view: "map", book: jobs.running!.book })}>
                <span className="dots3" aria-hidden="true"><i /><i /><i /></span>
                <span>‘{jobs.running.title}’ · {PHASES[jobs.running.phase]} · {elapsed(jobs.running)}</span>
              </button>
            )}
            {!jobs.running && written && (
              written.state === "done"
                ? <button type="button" className="jobnote ready" onClick={() => { to({ view: "lesson", path: `books/${written.book}/${written.concept}` }); setWritten(null); }}><span>{tr(`‘${written.title}’ 수업이 준비됐습니다 · 열기`, `The lesson ‘${written.title}’ is ready · Open`)}</span></button>
                : <button type="button" className="jobnote failed" onClick={() => { to({ view: "map", book: written.book }); setWritten(null); }}><span>{tr(`‘${written.title}’ 수업을 만들지 못했습니다`, `Could not create the lesson ‘${written.title}’`)}</span></button>
            )}
          </div>
          {/* A window installed as an app has no reload button of its own. Reading the page again also takes in a newer version of the app. */}
          <button type="button" className="tool reload" aria-label={tr("새로 고침", "Reload")} title={`${tr("새로 고침", "Reload")} (⌘R)`} onClick={() => location.reload()}>
            <ReloadIcon />
          </button>
          {engine !== "off" && path && (
            <button type="button" className="tool named" ref={tutorToggle} aria-controls="tutor-pane" aria-expanded={tutorOpen}
              title={`${tutorOpen ? tr("튜터 닫기", "Close tutor") : tr("튜터에게 묻기", "Ask the tutor")} (⌘J)`} onClick={() => setTutorOpen(!tutorOpen)}>
              <TutorIcon /><span>{tr("튜터", "Tutor")}</span>
            </button>
          )}
        </header>
        {route.view === "home" && <Home home={home} jobs={jobs} go={to} refresh={refresh} status={status} />}
        {route.view === "review" && <Review tutor={engine === "on"} saving={keeping} ready={ready} go={to} onChanged={refresh} />}
        {route.view === "map" && <MapView key={route.book} book={route.book} aim={route.concept} jobs={jobs} tutor={engine === "on"} saving={keeping} go={to} onChanged={refresh} />}
        {route.view === "record" && <RecordView book={route.book} concept={route.concept} go={to} />}
        {route.view === "new-book" && <NewBook status={status} go={to} onCreated={refresh} />}
        {route.view === "settings" && <Settings status={status} onChanged={refresh} />}
        {path && loaded.state === "ready" && (
          <LessonView key={loaded.session.key} lesson={loaded.lesson} base={`/lessons/${path}`} session={loaded.session} split={split} tutor={tutor} onWhere={setWhere} onRestart={restart}
            leftAt={loaded.leftAt} onLeave={() => to({ view: "home" })} onRecord={/^books\//.test(path) ? () => to({ view: "record", book: loaded.lesson.meta.book, concept: loaded.lesson.meta.concept }) : undefined} revealAll={new URLSearchParams(location.search).get("reveal") === "all"} />
        )}
        {path && loaded.state === "invalid" && (
          <div className="problems" role="alert">
            <b>{tr("이 수업 파일은 규격에 맞지 않아 열 수 없습니다.", "This lesson file does not match the format and cannot be opened.")}</b>
            <ul>{loaded.issues.map((i, k) => <li key={k}><code>{i.path || tr("(파일)", "(file)")}</code> {i.message}</li>)}</ul>
          </div>
        )}
      </div>
      {engine !== "off" && path && <TutorPane key={session?.key ?? "none"} tutor={session ? tutor : null} session={session} engine={engine} where={where} open={tutorOpen} onClose={() => { setTutorOpen(false); tutorToggle.current?.focus(); }} />}
    </div>
  );
}
