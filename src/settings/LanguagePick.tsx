import { useState } from "react";
import { chooseLanguage } from "../app/language.ts";
import { LANGS, lang, tr, type Lang } from "../lang.ts";

const NAMES: Record<Lang, string> = { ko: "한국어", en: "English" };
/** Named in both languages, so it can be found from the wrong one. */
export const LANGUAGE_LABEL = "언어 · Language";

/** Korean or English, for the screen and the tutor. Choosing one opens the page again in it. */
export function LanguagePick({ saving }: { saving: boolean }) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const choose = (next: Lang) => { setState("busy"); chooseLanguage(next, saving).catch(() => setState("failed")); };
  return (
    <>
      <div className="seg" role="radiogroup" aria-label={LANGUAGE_LABEL}>
        {LANGS.map((l) => <button key={l} type="button" role="radio" lang={l} aria-checked={lang() === l} disabled={state === "busy"} onClick={() => { if (l !== lang()) choose(l); }}>{NAMES[l]}</button>)}
      </div>
      {state === "failed" && <span className="formfail" role="alert">{tr("언어를 바꾸지 못했습니다.", "The language could not be changed.")}</span>}
    </>
  );
}
