/**
 * Draws the app's icon files from the two drawings in assets/, with the installed Chrome.
 *
 *   node scripts/make-icons.ts
 *
 * Run it again after changing a drawing. The results in public/icons/ are kept in the repository.
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dirname, "..");
const OUT = join(ROOT, "public", "icons");
const JOBS = [
  { from: "icon.svg", to: "icon-192.png", size: 192 },
  { from: "icon.svg", to: "icon-512.png", size: 512 },
  { from: "icon-maskable.svg", to: "icon-maskable-512.png", size: 512 },
];

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
for (const { from, to, size } of JOBS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html, body { margin: 0; background: transparent; } svg { display: block; width: ${size}px; height: ${size}px; }</style>${readFileSync(join(ROOT, "assets", from), "utf8")}`);
  await page.screenshot({ path: join(OUT, to), omitBackground: true });
  console.log("wrote", join("public", "icons", to));
}
await browser.close();
