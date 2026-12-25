/**
 * The learner's own note (learner/profile.md) and the app's settings (settings.json), both in the study folder.
 * The profile is plain text that the tutor reads; the learner writes it and the tutor skills add to it. Each
 * save from the app keeps the text it replaces under learner/history/.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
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

/** `notify`: a system notification on a day with cards due, sent once, at or after this hour. */
export const settingsShape = z.strictObject({
  notify: z.strictObject({ on: z.boolean(), hour: z.number().int().min(0).max(23) }),
});
export type Settings = z.infer<typeof settingsShape>;
export const DEFAULT_SETTINGS: Settings = { notify: { on: true, hour: 9 } };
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
