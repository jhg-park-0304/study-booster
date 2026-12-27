/**
 * The language the app speaks: Korean (sentences in Korean, technical terms left in English) or English.
 *
 * In the browser it is fixed for the life of a page. It is read once, from what this browser was last told or
 * else from the browser's own language, so text can be chosen anywhere, including at the top of a module. Changing
 * it reloads the page (src/app/language.ts). On the server it is read from the learner's settings at each use.
 *
 * Every piece of text the app writes itself is written twice, side by side: tr("복습", "Review").
 */
export const LANGS = ["ko", "en"] as const;
export type Lang = (typeof LANGS)[number];
export const LANG_KEY = "study-booster.lang";

const isLang = (value: unknown): value is Lang => LANGS.includes(value as Lang);

function ofBrowser(): Lang | null {
  if (typeof document === "undefined") return null;
  let kept: string | null = null;
  try { kept = localStorage.getItem(LANG_KEY); } catch { /* storage can be closed to the page */ }
  return isLang(kept) ? kept : navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en";
}

const fixed = ofBrowser();
if (fixed) document.documentElement.lang = fixed;
let source: () => Lang = () => fixed ?? "ko";

/** The server names where its language comes from; the browser never calls this. */
export const langFrom = (from: () => Lang) => { source = from; };
export const lang = (): Lang => source();
/** The Korean or the English of one piece of text, by the language in use. */
export const tr = <T>(ko: T, en: T): T => (source() === "en" ? en : ko);
