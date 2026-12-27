/** Keeping the screen's language and the learner's setting the same. The language itself is in src/lang.ts. */
import { LANG_KEY, lang, type Lang } from "../lang.ts";
import type { Settings } from "../server/profile.ts";
import { get, post } from "../tutor/client.ts";
import type { Status } from "../tutor/protocol.ts";

/** Tells this browser which language to open in next time. False when the browser would not keep it. */
function keep(next: Lang): boolean {
  try { localStorage.setItem(LANG_KEY, next); return localStorage.getItem(LANG_KEY) === next; } catch { return false; }
}
const store = async (next: Lang) => { await post("/api/settings", { ...(await get<Settings>("/api/settings")), language: next }); };

/**
 * On opening. The setting wins: a page that opened in another language opens again in the setting's. Where nothing
 * has been set yet, the language this page opened in is written down, so the tutor speaks what the screen does.
 */
export async function agreeOnLanguage(status: Status): Promise<void> {
  if (status.language === lang()) return;
  if (status.language) { if (keep(status.language)) location.reload(); return; }
  if (status.saving) await store(lang()).catch(() => {});
}

/** The learner's choice. The page opens again, since text all over it was chosen when it loaded. */
export async function chooseLanguage(next: Lang, saving: boolean): Promise<void> {
  if (saving) await store(next);
  if (keep(next)) location.reload();
}
