/** Which screen the window shows, kept in the address so that back, forward and reload work as in any page. */
import { useCallback, useEffect, useState } from "react";

export type Route =
  | { view: "home" }
  | { view: "review" }
  /** `concept` is the row of the map to bring into view. */
  | { view: "map"; book: string; concept?: string }
  /** What was written down of the sessions on a concept. */
  | { view: "record"; book: string; concept: string }
  | { view: "lesson"; path: string }
  | { view: "new-book" }
  | { view: "settings" };

export function readRoute(search = location.search): Route {
  const query = new URLSearchParams(search);
  const lesson = query.get("lesson");
  if (lesson) return { view: "lesson", path: lesson };
  const view = query.get("view");
  const book = query.get("book");
  if (view === "review" || view === "new-book" || view === "settings") return { view };
  if (view === "record" && book && query.get("concept")) return { view: "record", book, concept: query.get("concept")! };
  if (view === "map" && book) return { view: "map", book, ...(query.get("concept") ? { concept: query.get("concept")! } : {}) };
  return { view: "home" };
}

export function hrefOf(route: Route): string {
  const query = new URLSearchParams();
  if (route.view === "lesson") query.set("lesson", route.path);
  else if (route.view !== "home") query.set("view", route.view);
  if (route.view === "map" || route.view === "record") query.set("book", route.book);
  if ((route.view === "map" || route.view === "record") && route.concept) query.set("concept", route.concept);
  // `reveal=all` belongs to the render check and stays with the lesson it was given for.
  const reveal = new URLSearchParams(location.search).get("reveal");
  if (reveal && route.view === "lesson") query.set("reveal", reveal);
  const text = query.toString();
  return text ? `?${text}` : location.pathname;
}

export const sameRoute = (a: Route, b: Route) => hrefOf(a) === hrefOf(b);

export function useRoute(): [Route, (to: Route) => void] {
  const [route, setRoute] = useState<Route>(() => readRoute());
  useEffect(() => {
    const onPop = () => setRoute(readRoute());
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  const go = useCallback((to: Route) => {
    if (hrefOf(to) !== location.search && !(hrefOf(to) === location.pathname && !location.search)) history.pushState(null, "", hrefOf(to));
    setRoute(to);
    scrollTo(0, 0);
  }, []);
  return [route, go];
}
