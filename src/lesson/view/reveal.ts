/**
 * Keeps what an answer opens where the learner can see it.
 *
 * In one column, feedback and the figure behind a question appear below it, and on an ordinary window that
 * is below the visible area: measured on the first four generated lessons, 42 of 44 figures opened entirely
 * off screen. So after the learner acts on a question the page moves down by the least that shows the
 * response and, the first time, the first figure the answer unlocked. It never moves so far that the
 * response itself leaves the top, and it never moves up.
 *
 * With the figure stage beside the column, the figure opens next to the answer. The page then moves for the
 * response and for the bottom of that figure, and the stage (its scrolling inside, `.stagein`) moves to the
 * figure if it holds more than one.
 */

const MARGIN = 16;
/** How long a figure that is still loading (a sandbox reports its height late) may pull the page after it. */
const SETTLE_MS = 1500;

/**
 * `screen` holds the screen's blocks, `foot` is the bar pinned to the bottom of the window, `id` is the question
 * acted on, and `first` says whether this is the answer that opened its gated blocks. Returns a cleanup.
 */
export function bringIntoView(screen: HTMLElement, foot: HTMLElement, id: string, first: boolean): () => void {
  const own = screen.querySelector<HTMLElement>(`[data-block="${id}"]`);
  if (!own) return () => {};
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const stage = screen.querySelector<HTMLElement>(".stagein");
  const all = first ? [...screen.querySelectorAll<HTMLElement>(`[data-after="${id}"]`)] : [];
  const staged = all.find((el) => stage?.contains(el));
  // The stage moves only when the figure is not the one it already starts with.
  if (stage && staged) stage.scrollTo({ top: staged.offsetTop - parseFloat(getComputedStyle(stage).paddingTop), behavior: calm ? "auto" : "smooth" });
  const opened = all.filter((el) => !stage?.contains(el));
  // The region ends with the first figure the answer opened in the column, or with the question itself.
  const upto = opened.find((el) => el.querySelector(".exhibit")) ?? opened[0] ?? own;
  // It starts with the response. A numeric question marks each field, so its fields come first when there
  // is room for them and the figure together; otherwise the summary below them is where reading starts.
  // A written question keeps its tries above the box, so there reading starts at the newest try.
  const starts = [own.querySelector<HTMLElement>(".fields"), own.querySelector<HTMLElement>("[data-latest]") ?? own.querySelector<HTMLElement>(".fbslot"), own].filter((el) => el !== null);
  // The toolbar is pinned to the top of the window and covers what is behind it.
  const bar = document.querySelector<HTMLElement>(".bar");

  const move = () => {
    const ceiling = (bar?.getBoundingClientRect().bottom ?? 0) + MARGIN;
    const floor = foot.getBoundingClientRect().top - MARGIN;
    // The stage is part of the sheet and starts below the lesson's heading, so its figure can end under the way on.
    const bottom = Math.max(upto.getBoundingClientRect().bottom, staged?.getBoundingClientRect().bottom ?? 0);
    const from = starts.find((el) => bottom - el.getBoundingClientRect().top <= floor - ceiling) ?? starts.at(-2) ?? own;
    const by = Math.min(bottom - floor, from.getBoundingClientRect().top - ceiling);
    if (by > 4) scrollBy({ top: by, behavior: calm ? "auto" : "smooth" });
  };
  move();

  // A figure that grows after it opens is followed for a moment, unless the learner takes over the scrolling.
  const watcher = new ResizeObserver(move);
  watcher.observe(upto);
  const stop = () => {
    watcher.disconnect();
    clearTimeout(timer);
    for (const type of ["wheel", "touchstart", "keydown"] as const) removeEventListener(type, stop);
  };
  const timer = setTimeout(stop, SETTLE_MS);
  for (const type of ["wheel", "touchstart", "keydown"] as const) addEventListener(type, stop, { passive: true });
  return stop;
}
