/**
 * The day's review notice. The server is kept running from login on, so on a day with cards due it can say so
 * once, at or after the hour the learner chose, whether or not the app's window is open.
 *
 * macOS only: the notice is shown through `osascript`, so it carries the Script Editor's name and clicking it
 * does not open the app. The day a notice went out is kept in the study folder, so a server started again the
 * same day does not send a second one.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { dueCards, loadCards, storeFile, today } from "../review/cards.ts";
import type { Places } from "./lessons.ts";
import { readSettings } from "./profile.ts";
import { tr } from "../lang.ts";

const CHECK_EVERY_MS = 10 * 60 * 1000;
const sentFile = (places: Places) => join(places.studyHome, "log", "notice.json");

export type Send = (title: string, body: string) => void;
const banner: Send = (title, body) => {
  // The words are passed as arguments to the script, never spliced into it.
  execFile("osascript", ["-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)", "-e", "end run", title, body], { timeout: 10_000 }, () => {});
};

/** Sends today's notice if it is due and has not gone out. Says what it did, for the log and the checks. */
export function reviewNotice(places: Places, now = new Date(), send: Send = banner): "sent" | "off" | "early" | "already" | "none-due" {
  const { notify } = readSettings(places);
  if (!notify.on) return "off";
  if (now.getHours() < notify.hour) return "early";
  const on = today(now);
  const file = sentFile(places);
  try { if (existsSync(file) && (JSON.parse(readFileSync(file, "utf8")) as { on?: string }).on === on) return "already"; } catch { /* an unreadable note is written again */ }
  const due = dueCards(loadCards(storeFile(places.studyHome)), on).length;
  if (due === 0) return "none-due";
  send("Study Booster", tr(`오늘 복습할 카드가 ${due}장 있습니다.`, `${due} review card${due === 1 ? " is" : "s are"} due today.`));
  mkdirSync(join(places.studyHome, "log"), { recursive: true });
  writeFileSync(file, JSON.stringify({ on, cards: due }) + "\n");
  return "sent";
}

/** Looks every ten minutes from when the server starts. Returns what stops it. */
export function startReviewNotices(places: Places): () => void {
  if (process.platform !== "darwin" || process.env.STUDY_CHECK === "1" || process.env.STUDY_SAVE === "off" || process.env.STUDY_NOTIFY === "off") return () => {};
  const look = () => { try { reviewNotice(places); } catch (e) { console.error(`review notice: ${(e as Error).message}`); } };
  const first = setTimeout(look, 60_000);
  const timer = setInterval(look, CHECK_EVERY_MS);
  first.unref(); timer.unref();
  return () => { clearTimeout(first); clearInterval(timer); };
}
