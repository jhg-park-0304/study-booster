/**
 * The learner's own note (learner/profile.md) and the app's settings (settings.json), both in the study folder.
 * The profile is plain text that the tutor reads; the learner writes it and the tutor skills add to it. Each
 * save from the app keeps the text it replaces under learner/history/.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { LANGS, type Lang } from "../lang.ts";
import { AHEAD_ALL, AHEAD_DEFAULT } from "../settings/ahead.ts";
import type { Places } from "./lessons.ts";

export const PROFILE_MAX = 20_000;
const profileFile = (places: Places) => join(places.studyHome, "learner", "profile.md");

export const readProfile = (places: Places): string | null => (existsSync(profileFile(places)) ? readFileSync(profileFile(places), "utf8") : null);

export function writeProfile(places: Places, text: string): void {
  const file = profileFile(places);
  const before = readProfile(places);
  if (before === text) return;
  mkdirSync(join(places.studyHome, "learner", "history"), { recursive: true });
  if (before !== null) writeFileSync(join(places.studyHome, "learner", "history", `profile-${new Date().toISOString().replace(/[:.]/g, "-")}.md`), before);
  writeFileSync(`${file}.tmp`, text.endsWith("\n") ? text : `${text}\n`);
  renameSync(`${file}.tmp`, file);
}

/**
 * `notify`: a system notification on a day with cards due, sent once, at or after this hour.
 * `prepare.ahead`: how many of the next concepts of each book have their lessons written ahead (src/server/prepare.ts).
 * 0 is none, AHEAD_ALL the whole book. Absent, it is AHEAD_DEFAULT.
 * `language`: what the screen and the tutor speak. Absent until the app has been opened once; the screen then
 * writes down the language it opened in.
 */
export const settingsShape = z.strictObject({
  notify: z.strictObject({ on: z.boolean(), hour: z.number().int().min(0).max(23) }),
  prepare: z.strictObject({ ahead: z.number().int().min(0).max(AHEAD_ALL) }).optional(),
  language: z.enum(LANGS).optional(),
});
export type Settings = z.infer<typeof settingsShape>;
export const DEFAULT_SETTINGS: Settings = { notify: { on: true, hour: 9 } };
export const aheadOf = (settings: Settings): number => settings.prepare?.ahead ?? AHEAD_DEFAULT;
const settingsFile = (places: Places) => join(places.studyHome, "settings.json");

export function readSettings(places: Places): Settings {
  try {
    const parsed = settingsShape.safeParse(JSON.parse(readFileSync(settingsFile(places), "utf8")));
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  } catch { return DEFAULT_SETTINGS; }
}
export function writeSettings(places: Places, settings: Settings): void {
  mkdirSync(places.studyHome, { recursive: true });
  writeFileSync(`${settingsFile(places)}.tmp`, JSON.stringify(settings, null, 2) + "\n");
  renameSync(`${settingsFile(places)}.tmp`, settingsFile(places));
}

/** The language in use, read from the settings at most once a second: the tutor asks for it at every piece of text. */
export function languageOf(places: Places): () => Lang {
  let read = 0;
  let kept: Lang = "ko";
  return () => {
    if (Date.now() - read > 1000) { kept = readSettings(places).language ?? "ko"; read = Date.now(); }
    return kept;
  };
}
