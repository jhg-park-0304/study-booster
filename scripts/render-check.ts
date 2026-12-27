/**
 * Draws a lesson in a real browser and reports what goes wrong: script errors, content wider than
 * its container, labels that leave their figure, do not fit their box, or sit on top of each other,
 * and sandbox fragments that fail to load, make requests, or leave their frame.
 *
 * Every screen is drawn with all gated blocks open, in one column at desktop and phone width and in
 * two panes at a wide window, and every view, scene and sandbox control is operated once.
 * Uses the installed Google Chrome.
 */
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { chromium, type Frame, type Page } from "playwright-core";
import { createServer } from "vite";
import type { Issue } from "../src/lesson/refs.ts";
import type { Lesson } from "../src/lesson/schema.ts";

const ROOT = join(import.meta.dirname, "..");
const STEP = ".lesson > div:not([hidden])";
/** One column beside the lesson list, a phone, and the two-pane window (reading column and figure stage). */
const WIDTHS = [1012, 390, 1440];

/** Runs inside the page or a sandbox frame. Returns problems with what is drawn under `root`. */
const MEASURE = `(root) => {
  const problems = [];
  const scope = document.querySelector(root);
  if (!scope) return ["nothing is drawn"];
  if (document.documentElement.scrollWidth > innerWidth + 1) problems.push("the page scrolls sideways");
  const edge = scope.getBoundingClientRect();
  for (const el of scope.querySelectorAll("*")) {
    if (el.closest("svg") && el.tagName !== "svg") continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && (r.right > edge.right + 1 || r.left < edge.left - 1)) {
      problems.push("<" + el.tagName.toLowerCase() + (el.className && typeof el.className === "string" ? "." + el.className.split(" ")[0] : "") + "> sticks out of its container");
      break;
    }
  }
  for (const svg of scope.querySelectorAll("svg")) {
    const view = svg.viewBox.baseVal;
    if (!view || !view.width) continue;
    const texts = [...svg.querySelectorAll("text")].filter((t) => t.textContent.trim()).map((t) => ({ t, box: t.getBBox(), label: t.textContent.trim().slice(0, 24) }));
    for (const { t, box, label } of texts) {
      if (box.x < view.x - 1 || box.x + box.width > view.x + view.width + 1) problems.push('"' + label + '" runs outside the figure');
      const room = Number(t.dataset.max);
      if (room && box.width > room) problems.push('"' + label + '" is ' + Math.round(box.width) + " wide but its box has room for " + room);
    }
    for (let i = 0; i < texts.length; i++) for (let j = i + 1; j < texts.length; j++) {
      const a = texts[i].box, b = texts[j].box;
      const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      if (w > 2 && h > 2) problems.push('"' + texts[i].label + '" overlaps "' + texts[j].label + '"');
    }
  }
  return problems;
}`;

const settle = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

/** With `shots`, also saves a picture of every screen (desktop width, all blocks open) to that folder. */
export async function renderCheck(lessonFile: string, lesson: Lesson, shots?: string): Promise<Issue[]> {
  const issues: Issue[] = [];
  const seen = new Set<string>();
  let where = "";
  const add = (message: string) => {
    const key = `${where}: ${message}`;
    if (!seen.has(key)) { seen.add(key); issues.push({ path: where, message }); }
  };

  process.env.LESSON_CHECK_DIR = resolve(dirname(lessonFile));
  // A check run: the tutor stays out of it (no Claude usage) and nothing is saved in the study folder.
  process.env.STUDY_CHECK = "1";
  const server = await createServer({ root: ROOT, server: { port: 4321, strictPort: false }, logLevel: "error" });
  await server.listen();
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of WIDTHS) {
      // Motion is off so figures are measured in their finished state.
      // The viewport is tall so a whole screen fits without scrolling inside the lesson card.
      // The screen's own words (buttons, labels) are drawn in the language the lesson is written in.
      const context = await browser.newContext({ viewport: { width, height: 2200 }, reducedMotion: "reduce", locale: /[가-힣]/.test(JSON.stringify(lesson.steps)) ? "ko-KR" : "en-US" });
      const page = await context.newPage();
      const inSandbox = (frame: Frame | null) => frame !== null && frame !== page.mainFrame();
      page.on("pageerror", (e) => add(`script error: ${e.message}`));
      page.on("console", (m) => m.type() === "error" && add(`console error: ${m.text().slice(0, 200)}`));
      page.on("request", (r) => inSandbox(r.frame()) && add(`a sandbox requested ${r.url().slice(0, 80)}`));
      page.on("framenavigated", (f) => inSandbox(f) && f.url() !== "about:srcdoc" && add(`a sandbox left its frame for ${f.url().slice(0, 80)}`));

      where = `render[${width}px]`;
      await page.goto(`${server.resolvedUrls!.local[0]}?lesson=_check&reveal=all`);
      await page.locator(".lesson h2, .problems").first().waitFor();
      if (await page.locator(".problems").count()) { add("the screen refused the lesson file"); await context.close(); continue; }

      for (let k = 0; k < lesson.steps.length; k++) {
        where = `render[${width}px] steps[${k}]`;
        if (k > 0) await page.locator(`${STEP} .foot .next`).click();
        const measure = async () => { await settle(page); for (const p of await page.evaluate(`(${MEASURE})(${JSON.stringify(STEP)})`) as string[]) add(p); };

        // Sandboxes load on their own time; each must appear and report a height.
        const expected = lesson.steps[k]!.blocks.filter((b) => b.type === "sandbox").length;
        if (expected) {
          const loaded = await page.waitForFunction(([sel, n]) => {
            const frames = [...document.querySelectorAll(`${sel} iframe`)] as HTMLElement[];
            return frames.length === n && frames.every((f) => f.dataset.ready === "true");
          }, [STEP, expected] as const, { timeout: 8000 }).then(() => true, () => false);
          if (!loaded) add("a sandbox did not finish loading");
        }
        await measure();
        if (shots && width === WIDTHS[0]) {
          mkdirSync(shots, { recursive: true });
          await page.locator(STEP).screenshot({ path: join(shots, `screen-${String(k + 1).padStart(2, "0")}.png`) });
        }

        // Each view and scene is drawn once.
        const groups = page.locator(`${STEP} .seg`);
        for (let g = 0; g < await groups.count(); g++) {
          const buttons = groups.nth(g).locator("button");
          for (let i = 0; i < await buttons.count(); i++) { await buttons.nth(i).click(); await measure(); }
        }
        // Sliders the screen provides are taken to both ends.
        const sliders = page.locator(`${STEP} input[type=range]:not(:disabled)`);
        for (let s = 0; s < await sliders.count(); s++) {
          for (const end of ["min", "max"] as const) {
            await sliders.nth(s).evaluate((el, at) => {
              const input = el as HTMLInputElement;
              Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, input[at]);
              input.dispatchEvent(new Event("input", { bubbles: true }));
            }, end);
            await measure();
          }
        }
        // Inside each sandbox: every slider to both ends, every button once.
        for (const handle of await page.locator(`${STEP} iframe`).elementHandles()) {
          const frame = await handle.contentFrame();
          if (!frame) continue;
          const operate = async (script: string) => {
            await frame.evaluate(script).catch((e) => add(`sandbox error: ${(e as Error).message.split("\n")[0]}`));
            await settle(page);
            for (const p of await frame.evaluate(`(${MEASURE})("body")`).catch(() => []) as string[]) add(`sandbox: ${p}`);
          };
          await operate("0");
          const count = await frame.evaluate(() => document.querySelectorAll("input[type=range], button").length);
          for (let c = 0; c < count; c++) {
            for (const end of ["min", "max"]) {
              await operate(`(() => { const el = document.querySelectorAll("input[type=range], button")[${c}];
                if (el.tagName === "BUTTON") { if ("${end}" === "min") el.click(); return; }
                el.value = el.${end}; el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
            }
          }
        }
      }
      await context.close();
    }
  } finally {
    await browser.close();
    await server.close();
  }
  return issues;
}
