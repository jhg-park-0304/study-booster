/**
 * The list beside the screen. Today and review come first; then every book as a tree, as in a file browser:
 * the book, its chapters, and each chapter's concepts. A concept that has a lesson opens it; one that has none
 * goes to its row in the book's map, where a lesson can be asked for.
 */
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { tr } from "../lang.ts";
import { STUDIED, type Concept } from "../map/schema.ts";
import type { MapData } from "../map/view/MapView.tsx";
import type { Home } from "../server/home.ts";
import type { Reached } from "../tutor/protocol.ts";
import type { Jobs } from "./jobs.ts";
import type { Route } from "./route.ts";
import { DEPTH } from "./text.ts";

export type Entry = { path: string; title: string; chapter?: string; group: string; reached?: Reached };
export type Book = { slug: string; title: string; done?: number; studied?: number };

/** Which branches the learner opened or shut, by key ("book:ddia", "ch:ddia/3"). A branch not named here takes its default. */
const TREE_KEY = "study-booster.tree";

const icon = (children: ReactNode) => (
  <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const TodayIcon = () => icon(<><rect x="3" y="4.25" width="14" height="12.5" rx="3" /><path d="M3 8.25h14M7 2.75v3M13 2.75v3" /></>);
const CardsIcon = () => icon(<><rect x="5.25" y="6.25" width="11.5" height="9.5" rx="2.5" /><path d="M3.25 12.5v-6a2.5 2.5 0 0 1 2.5-2.5h8" /></>);
const PlusIcon = () => icon(<path d="M10 4.5v11M4.5 10h11" />);
const GearIcon = () => icon(<><circle cx="10" cy="10" r="2.5" /><path d="M10 2.75v2M10 15.25v2M2.75 10h2M15.25 10h2M4.9 4.9l1.4 1.4M13.7 13.7l1.4 1.4M4.9 15.1l1.4-1.4M13.7 6.3l1.4-1.4" /></>);
const small = (children: ReactNode) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);
const MapIcon = () => small(<><circle cx="4" cy="4.25" r="1.5" /><circle cx="4" cy="11.75" r="1.5" /><circle cx="12" cy="8" r="1.5" /><path d="M5.5 4.25h2.75a2.5 2.5 0 0 1 2.5 2.5M5.5 11.75h2.75a2.5 2.5 0 0 0 2.5-2.5" /></>);
const Chevron = () => (
  <svg className="chev" width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 6.5 9.5 10 6 13.5" /></svg>
);

type State = "done" | "doing" | "ready" | "bare" | "off";
/** The mark before a concept or a lesson. The words beside it are in the row's title and for a screen reader. */
const Mark = ({ state }: { state: State }) => state === "done"
  ? <span className="tmark done"><svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 7.4l2.7 2.7L11 4.4" /></svg></span>
  : <span className={`tmark ${state}`} aria-hidden="true"><i /></span>;

function useOpen() {
  const [chosen, setChosen] = useState<Record<string, boolean>>(() => {
    try { const saved: unknown = JSON.parse(localStorage.getItem(TREE_KEY) ?? "{}"); return saved && typeof saved === "object" && !Array.isArray(saved) ? saved as Record<string, boolean> : {}; }
    catch { return {}; }
  });
  const set = useCallback((key: string, open: boolean) => setChosen((now) => {
    if (now[key] === open) return now;
    const next = { ...now, [key]: open };
    localStorage.setItem(TREE_KEY, JSON.stringify(next));
    return next;
  }), []);
  return [chosen, set] as const;
}

type Props = {
  route: Route;
  to: (next: Route) => void;
  home: Home | null;
  entries: Entry[];
  books: Book[];
  /** Each book's map, by the book's folder name. A book whose map could not be read is not in it. */
  trees: Record<string, MapData>;
  jobs: Jobs;
  list: RefObject<HTMLElement | null>;
};

export function Side({ route, to, home, entries, books, trees, jobs, list }: Props) {
  const [chosen, setOpen] = useOpen();
  const path = route.view === "lesson" ? route.path : null;
  const byPath = useMemo(() => new Map(entries.map((e) => [e.path, e])), [entries]);
  // Two lessons can carry the same title (a regenerated one, an example), so the folder name tells them apart.
  const repeated = useMemo(() => new Set(entries.filter((e, i) => entries.some((o, k) => k !== i && o.title === e.title)).map((e) => e.path)), [entries]);
  // The example lessons show the lesson format. They are something to try before there is a book, and are out of the way after.
  const examples = books.length === 0 || path?.startsWith("examples/") ? entries.filter((e) => e.path.startsWith("examples/")) : [];

  /** The branches that hold the place in view, outermost first. */
  const around = useMemo(() => {
    if (path?.startsWith("examples/")) return ["examples"];
    const [book, slug] = route.view === "map" || route.view === "record" ? [route.book, route.concept] : /^books\/([^/]+)\/([^/]+)$/.exec(path ?? "")?.slice(1) ?? [];
    if (!book) return [];
    if (!slug) return [`book:${book}`];
    const chapter = trees[book]?.map.parts.flatMap((p) => p.chapters).find((c) => c.concepts.some((x) => x.slug === slug));
    return [`book:${book}`, chapter ? `ch:${book}/${chapter.number}` : trees[book] ? `other:${book}` : ""].filter(Boolean);
  }, [route, path, trees]);
  // Going to a place opens the branches around it, as a file browser shows the file in view.
  const aim = around.join(" ");
  useEffect(() => { for (const key of aim.split(" ").filter(Boolean)) setOpen(key, true); }, [aim, setOpen]);
  const shown = around.every((key) => chosen[key] !== false);
  useEffect(() => { if (shown) list.current?.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" }); }, [aim, shown, list]);

  /** A book is open until it is shut. A chapter is shut until it is opened, unless something in it is under way or comes next. */
  const isOpen = (key: string, byDefault: boolean) => chosen[key] ?? byDefault;
  const within = (key: string) => (around.includes(key) ? " within" : "");

  const reachOf = (reached: Reached) => <span className="reach"><span className="sr">{tr("진행 ", "Progress ")}</span>{reached.at}/{reached.of}</span>;

  const lessonRow = (e: Entry, level: 1 | 2) => {
    const state: State = e.reached?.finished ? "done" : e.reached ? "doing" : "ready";
    return (
      <li key={e.path}>
        <button type="button" className={`l${level}`} aria-current={e.path === path ? "page" : undefined} title={e.title} onClick={() => to({ view: "lesson", path: e.path })}>
          <Mark state={state} />
          <span className="name">{e.title}{(e.chapter || repeated.has(e.path)) && <small>{[e.chapter, repeated.has(e.path) && e.path.split("/").at(-1)].filter(Boolean).join(" · ")}</small>}</span>
          {state === "done" ? <span className="sr">{tr("마친 수업", "Lesson done")}</span> : e.reached && reachOf(e.reached)}
        </button>
      </li>
    );
  };

  const conceptRow = (book: string, concept: Concept) => {
    const lesson = `books/${book}/${concept.slug}`;
    const entry = byPath.get(lesson);
    const reached = entry?.reached;
    const studied = STUDIED.includes(concept.depth);
    // A lesson gone into again after it was finished is under way again, whatever the map says of the concept.
    const again = reached !== undefined && !reached.finished;
    const done = !again && (reached?.finished || concept.status?.state === "done");
    const doing = again || (!done && concept.status?.state === "doing");
    const writing = jobs.running?.book === book && jobs.running.concept === concept.slug;
    const state: State = done ? "done" : doing ? "doing" : !studied ? "off" : entry ? "ready" : "bare";
    const said = done ? tr("마침", "Done") : doing ? tr("진행 중", "In progress") : !studied ? DEPTH[concept.depth] : writing ? tr("수업을 쓰는 중", "Writing the lesson") : entry ? tr("수업 있음", "Lesson ready") : tr("수업 없음", "No lesson yet");
    const current = lesson === path || ((route.view === "map" || route.view === "record") && route.book === book && route.concept === concept.slug);
    // A finished concept shows what was done: the lesson with its answers when it was finished there, the record of
    // the sessions when it was finished in conversation. A lesson written since for such a concept is reached from the record.
    const record = done && !reached && trees[book]?.concepts[concept.slug]?.record;
    const target: Route = record ? { view: "record", book, concept: concept.slug } : entry ? { view: "lesson", path: lesson } : { view: "map", book, concept: concept.slug };
    return (
      <li key={concept.slug}>
        <button type="button" className={entry || record ? "l2" : "l2 bare"} aria-current={current ? "page" : undefined} title={`${concept.title} · ${said}`} onClick={() => to(target)}>
          <Mark state={state} />
          <span className="name">{concept.title}</span>
          {writing ? <span className="reach"><span className="dots3" aria-hidden="true"><i /><i /><i /></span><span className="sr">{said}</span></span>
            : reached && !done ? reachOf(reached)
            : state === "off" ? <span className="reach">{said}</span>
            : <span className="sr">{said}</span>}
        </button>
      </li>
    );
  };

  const branch = (key: string, level: 0 | 1, open: boolean, label: ReactNode, title: string, count: ReactNode, children: () => ReactNode) => (
    <li key={key}>
      <button type="button" className={`l${level} node${open ? "" : within(key)}`} aria-expanded={open} title={title} onClick={() => setOpen(key, !open)}>
        <Chevron />{label}{count}
      </button>
      {open && <ul>{children()}</ul>}
    </li>
  );

  const bookNode = (book: Book) => {
    const tree = trees[book.slug];
    const mine = entries.filter((e) => e.path.startsWith(`books/${book.slug}/`));
    const inMap = new Set(tree?.map.parts.flatMap((p) => p.chapters.flatMap((c) => c.concepts.map((x) => `books/${book.slug}/${x.slug}`))));
    const others = mine.filter((e) => !inMap.has(e.path));
    const next = home?.next.find((n) => n.book === book.slug)?.concept;
    const onMap = route.view === "map" && route.book === book.slug && !route.concept;
    return branch(`book:${book.slug}`, 0, isOpen(`book:${book.slug}`, true), <span className="name">{book.title}</span>, book.title,
      book.studied ? <span className="reach"><span className="sr">{tr("마친 개념 ", "Concepts done ")}</span>{book.done}/{book.studied}</span> : null,
      () => (
        <>
          {tree && (
            <li>
              <button type="button" className="l1" aria-current={onMap ? "page" : undefined} onClick={() => to({ view: "map", book: book.slug })}>
                <span className="glyph"><MapIcon /></span><span className="name">{tr("개념 지도", "Concept map")}</span>
              </button>
            </li>
          )}
          {tree?.map.parts.flatMap((p) => p.chapters).map((chapter) => {
            const key = `ch:${book.slug}/${chapter.number}`;
            const studied = chapter.concepts.filter((c) => STUDIED.includes(c.depth));
            const ended = studied.filter((c) => c.status?.state === "done" || byPath.get(`books/${book.slug}/${c.slug}`)?.reached?.finished).length;
            const active = chapter.concepts.some((c) => c.slug === next || c.status?.state === "doing" || (byPath.get(`books/${book.slug}/${c.slug}`)?.reached && !byPath.get(`books/${book.slug}/${c.slug}`)!.reached!.finished));
            return branch(key, 1, isOpen(key, active), <span className="numbered"><span className="num">{chapter.number}</span><span className="name">{chapter.title}</span></span>, tr(`${chapter.number}장 ${chapter.title}`, `Chapter ${chapter.number}: ${chapter.title}`),
              studied.length > 0 ? <span className="reach"><span className="sr">{tr("마친 개념 ", "Concepts done ")}</span>{ended}/{studied.length}</span> : null,
              () => chapter.concepts.map((c) => conceptRow(book.slug, c)));
          })}
          {tree && others.length > 0 && branch(`other:${book.slug}`, 1, isOpen(`other:${book.slug}`, false), <span className="name">{tr("그 밖의 수업", "Other lessons")}</span>, tr("지도에 없는 수업", "Lessons not on the map"), <span className="reach">{others.length}</span>, () => others.map((e) => lessonRow(e, 2)))}
          {!tree && mine.map((e) => lessonRow(e, 1))}
        </>
      ));
  };

  const placeRow = (label: string, glyph: ReactNode, target: Route, on: boolean, extra?: ReactNode) => (
    <li>
      <button type="button" className="place" aria-current={on ? "page" : undefined} onClick={() => to(target)}>
        <span className="glyph">{glyph}</span><span className="name">{label}</span>{extra}
      </button>
    </li>
  );

  // Up and down move along the rows in view; right opens a branch, left shuts it or goes to the branch a row is in.
  const onKeys = (e: KeyboardEvent<HTMLElement>) => {
    const at = (e.target as HTMLElement).closest("button");
    if (!at || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
    const open = at.getAttribute("aria-expanded");
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
      rows[rows.indexOf(at) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (e.key === "ArrowRight" && open === "false") at.click();
    else if (e.key === "ArrowLeft" && open === "true") at.click();
    else if (e.key === "ArrowLeft") at.closest("ul")?.closest("li")?.querySelector<HTMLButtonElement>(":scope > button")?.focus();
    else return;
    e.preventDefault();
  };

  return (
    <nav className="side" id="lesson-list" aria-label={tr("목록", "Sidebar")} ref={list} onKeyDown={onKeys}>
      <p className="brand">Study Booster</p>
      <ul className="files">
        {placeRow(tr("오늘", "Today"), <TodayIcon />, { view: "home" }, route.view === "home")}
        {placeRow(tr("복습", "Review"), <CardsIcon />, { view: "review" }, route.view === "review",
          home && home.due.count > 0 ? <span className="reach due"><span className="sr">{tr("오늘 복습할 카드 ", "Cards to review today ")}</span>{home.due.count}</span> : undefined)}
      </ul>
      {(books.length > 0 || examples.length > 0) && (
        <section>
          <h2>{tr("책", "Books")}</h2>
          <ul className="tree">
            {books.map(bookNode)}
            {examples.length > 0 && branch("examples", 0, isOpen("examples", false), <span className="name">{tr("예시", "Examples")}</span>, tr("예시 수업", "Example lessons"), <span className="reach">{examples.length}</span>, () => examples.map((e) => lessonRow(e, 1)))}
          </ul>
        </section>
      )}
      <section>
        <ul className="files">
          {placeRow(tr("책 추가", "Add book"), <PlusIcon />, { view: "new-book" }, route.view === "new-book")}
          {placeRow(tr("설정", "Settings"), <GearIcon />, { view: "settings" }, route.view === "settings")}
        </ul>
      </section>
    </nav>
  );
}
