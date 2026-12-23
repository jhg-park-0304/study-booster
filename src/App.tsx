import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { checkReferences, type Issue } from "./lesson/refs.ts";
import { lesson as lessonSchema, type Lesson } from "./lesson/schema.ts";
import { LessonView } from "./lesson/view/LessonView.tsx";

type Entry = { path: string; title: string; chapter?: string; group: string };
type Loaded = { state: "loading" } | { state: "ready"; lesson: Lesson } | { state: "invalid"; issues: Issue[] };

/** Width of the docked lesson list. The same number as --side-w in styles.css. */
const SIDE_WIDTH = 260;
/** From this window width the lesson list sits beside the lesson. Below it, the list opens over the lesson. */
const DOCK_MIN = 900;
/** The lesson and its figure stand side by side once the room left for the two is at least this wide. */
const SPLIT_MIN = 1080;
const LIST_KEY = "study-booster.lesson-list";

const onResize = (notify: () => void) => { addEventListener("resize", notify); return () => removeEventListener("resize", notify); };
const useWindowAtLeast = (width: number) => useSyncExternalStore(onResize, () => innerWidth >= width);

/** Reads a lesson file and holds it to the same checks as scripts/check-lesson.ts. */
async function load(path: string): Promise<Loaded> {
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

const ListIcon = () => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
    <rect x="2.25" y="3.75" width="15.5" height="12.5" rx="3" /><path d="M7.5 3.75v12.5" />
  </svg>
);

/** The window: the lesson list, a toolbar, and the lesson being studied. The tutor pane arrives in M2. */
export function App() {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [path, setPath] = useState<string | null>(() => new URLSearchParams(location.search).get("lesson"));
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });

  // Beside the lesson the list stays as the learner left it. Over the lesson it opens only while it is being used.
  const dockable = useWindowAtLeast(DOCK_MIN);
  const [kept, setKept] = useState(() => localStorage.getItem(LIST_KEY) !== "closed");
  const [drawer, setDrawer] = useState(false);
  const listOpen = dockable ? kept : drawer;
  const docked = dockable && kept;
  const split = useWindowAtLeast(SPLIT_MIN + (docked ? SIDE_WIDTH : 0));
  const toggle = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);

  const setList = useCallback((open: boolean) => {
    if (innerWidth >= DOCK_MIN) { setKept(open); localStorage.setItem(LIST_KEY, open ? "open" : "closed"); }
    else setDrawer(open);
  }, []);
  // Besides the toolbar button: ⌘B or Ctrl+B, and Escape closes the list when it lies over the lesson.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b") { e.preventDefault(); setList(!listOpen); }
      else if (e.key === "Escape" && drawer && !dockable) { setDrawer(false); toggle.current?.focus(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [listOpen, drawer, dockable, setList]);
  // A list opened over the lesson takes the keyboard to the lesson being studied.
  useEffect(() => {
    if (drawer && !dockable) (list.current?.querySelector<HTMLElement>("[aria-current]") ?? list.current?.querySelector<HTMLElement>("button"))?.focus();
  }, [drawer, dockable]);

  useEffect(() => {
    fetch("/lessons/index.json").then((r) => r.json()).then((items: Entry[]) => {
      setEntries(items);
      setPath((current) => current ?? items[0]?.path ?? null);
    });
  }, []);

  useEffect(() => {
    if (!path) return;
    let live = true;
    setLoaded({ state: "loading" });
    load(path).then((result) => live && setLoaded(result));
    const query = new URLSearchParams(location.search);
    query.set("lesson", path);
    history.replaceState(null, "", `?${query}`);
    return () => { live = false; };
  }, [path]);

  const groups = [...new Set(entries.map((e) => e.group))];
  const current = entries.find((e) => e.path === path);
  // Two lessons can carry the same title (a regenerated one, an example), so the folder name tells them apart.
  const repeated = new Set(entries.filter((e, i) => entries.some((o, k) => k !== i && o.title === e.title)).map((e) => e.path));
  const overlay = listOpen && !dockable;

  return (
    <div className={docked ? "app docked" : "app"}>
      {listOpen && (
        <nav className="side" id="lesson-list" aria-label="수업 목록" ref={list}>
          <p className="brand">Study Booster</p>
          {groups.map((group) => (
            <section key={group}>
              <h2>{group}</h2>
              <ul className="files">
                {entries.filter((e) => e.group === group).map((e) => (
                  <li key={e.path}>
                    <button type="button" aria-current={e.path === path ? "page" : undefined} onClick={() => { setPath(e.path); setDrawer(false); }}>
                      {e.chapter && <span className="ch">{e.chapter}</span>}
                      <span className="name">{e.title}{repeated.has(e.path) && <small>{e.path.split("/").at(-1)}</small>}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      )}
      {overlay && <button type="button" className="scrim" aria-label="수업 목록 닫기" onClick={() => setDrawer(false)} />}
      <div className="frame">
        <header className="bar">
          <button type="button" className="tool" ref={toggle} aria-controls="lesson-list" aria-expanded={listOpen}
            aria-label={listOpen ? "수업 목록 숨기기" : "수업 목록 보이기"} title={`${listOpen ? "수업 목록 숨기기" : "수업 목록 보이기"} (⌘B)`}
            onClick={() => setList(!listOpen)}>
            <ListIcon />
          </button>
          <p className="where">{current?.group ?? "Study Booster"}</p>
        </header>
        {loaded.state === "ready" && path && (
          <LessonView key={path} lesson={loaded.lesson} base={`/lessons/${path}`} split={split}
            revealAll={new URLSearchParams(location.search).get("reveal") === "all"} />
        )}
        {loaded.state === "invalid" && (
          <div className="problems" role="alert">
            <b>이 수업 파일은 규격에 맞지 않아 열 수 없습니다.</b>
            <ul>{loaded.issues.map((i, k) => <li key={k}><code>{i.path || "(파일)"}</code> {i.message}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}
