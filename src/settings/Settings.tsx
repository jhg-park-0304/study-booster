import { useEffect, useState } from "react";
import { Page } from "../app/Page.tsx";
import { tr } from "../lang.ts";
import type { Settings as Stored } from "../server/profile.ts";
import { AHEAD_ALL, AHEAD_DEFAULT } from "../settings/ahead.ts";
import { get, post } from "../tutor/client.ts";
import type { Status } from "../tutor/protocol.ts";
import { LANGUAGE_LABEL, LanguagePick } from "./LanguagePick.tsx";
import { ProfileSetup } from "./ProfileSetup.tsx";

const ENGINE: Record<Status["engine"], string> = {
  on: tr("연결됨. 수업을 만들고 답을 읽습니다.", "Connected. It creates lessons and reads your answers."),
  missing: tr("찾지 못했습니다. Claude Code를 설치하고 로그인한 뒤 이 창을 새로 고쳐 주세요.", "Not found. Install Claude Code and sign in, then reload this window."),
  "signed-out": tr("설치되어 있지만 로그인되어 있지 않습니다. 터미널에서 claude를 실행해 로그인한 뒤 이 창을 새로 고쳐 주세요.", "Installed, but not signed in. Run claude in a terminal to sign in, then reload this window."),
  off: tr("꺼져 있습니다. 답은 스스로 확인하는 방식으로 진행합니다.", "Turned off. You check your answers yourself."),
};

/** The learner's profile, the daily review notice, and what this run of the app can do. */
export function Settings({ status, onChanged }: { status: Status | null; onChanged: () => void }) {
  const [profile, setProfile] = useState<string | null | undefined>(undefined);
  const [text, setText] = useState("");
  const [kept, setKept] = useState<"idle" | "busy" | "saved" | "failed">("idle");
  const [settings, setSettings] = useState<Stored | null>(null);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const readProfile = () => get<{ text: string | null }>("/api/profile").then((p) => { setProfile(p.text); setText(p.text ?? ""); }, () => setProfile(null));
  useEffect(() => { void readProfile(); get<Stored>("/api/settings").then(setSettings, () => {}); }, []);
  const saving = status?.saving ?? false;

  const saveProfile = () => {
    setKept("busy");
    post("/api/profile", { text }).then(() => { setProfile(text); setKept("saved"); onChanged(); }, () => setKept("failed"));
  };
  const change = (next: Stored) => {
    const before = settings;
    setSettings(next);
    setSettingsFailed(false);
    post<Stored>("/api/settings", next).then(setSettings, () => { setSettings(before); setSettingsFailed(true); });
  };

  return (
    <Page title={tr("설정", "Settings")} fit className="settings">
      <section className="sset" aria-labelledby="s-profile">
        <h2 id="s-profile">{tr("프로필", "Profile")}</h2>
        <p className="small">{tr("튜터가 수업을 쓰고 예시를 고를 때 읽습니다. 학습 폴더에 저장하고, 고치기 전 내용도 그대로 보관합니다.", "The tutor reads this when it writes lessons and picks examples. It is saved in the study folder, and what it said before each edit is kept too.")}</p>
        {profile === undefined ? null : profile === null && saving ? <ProfileSetup onDone={() => { void readProfile(); onChanged(); }} /> : (
          <>
            <textarea className="answerbox profile" aria-labelledby="s-profile" rows={14} value={text} readOnly={!saving} spellCheck={false}
              onChange={(e) => { setText(e.target.value); setKept("idle"); }} />
            <div className="row acts">
              <button type="button" className="btn pri" disabled={!saving || kept === "busy" || text.trim() === "" || text === profile} onClick={saveProfile}>{tr("저장", "Save")}</button>
              {kept === "saved" && <span className="small" role="status">{tr("저장했습니다.", "Saved.")}</span>}
              {kept === "failed" && <span className="formfail" role="alert">{tr("저장하지 못했습니다.", "Could not save.")}</span>}
              {!saving && status && <span className="small">{tr("저장하지 않는 실행이라 고칠 수 없습니다.", "This run does not save, so the profile cannot be edited.")}</span>}
            </div>
          </>
        )}
      </section>

      <section className="sset" aria-labelledby="s-language">
        <h2 id="s-language">{LANGUAGE_LABEL}</h2>
        <p className="small">{tr("화면과 튜터의 말이 바뀝니다. 한국어에서는 설명은 한국어로, 기술 용어는 영어 그대로 씁니다. 이미 만든 수업과 기록은 쓰인 언어 그대로 남습니다.", "Changes the screen and what the tutor says. In Korean, explanations are in Korean and technical terms stay in English. Lessons and records already made stay in the language they were written in.")}</p>
        <div className="row acts"><LanguagePick saving={saving} /></div>
      </section>

      <section className="sset" aria-labelledby="s-ahead">
        <h2 id="s-ahead">{tr("수업 미리 만들기", "Lessons ahead")}</h2>
        <p className="small">{tr("책마다 공부 순서에서 다음 개념들의 수업을 튜터가 뒤에서 미리 써 둡니다. 한 번에 하나씩 쓰고, 하나에 10~20분이 걸리며 Claude 사용량을 꽤 씁니다. 책 전체를 고르면 수십 개를 이어서 쓰므로 사용량 한도에 닿을 수 있습니다.", "For each book, the tutor writes the lessons of the next concepts in study order in the background. It writes one at a time; each takes 10 to 20 minutes and a good deal of your Claude usage. Whole book means dozens in a row, which can reach your usage limit.")}</p>
        {settings && (
          <div className="srows">
            <label className="srow"><span>{tr("미리 만들 수업", "Keep ready")}</span>
              <select className="depthsel" value={settings.prepare?.ahead ?? AHEAD_DEFAULT} disabled={!saving} onChange={(e) => change({ ...settings, prepare: { ahead: Number(e.target.value) } })}>
                <option value={0}>{tr("만들지 않음 (직접 만들기)", "None (create by hand)")}</option>
                {[1, 3, 5].map((n) => <option key={n} value={n}>{tr(`다음 ${n}개`, `Next ${n}`)}</option>)}
                <option value={AHEAD_ALL}>{tr("책 전체", "Whole book")}</option>
              </select>
            </label>
          </div>
        )}
      </section>

      <section className="sset" aria-labelledby="s-notify">
        <h2 id="s-notify">{tr("복습 알림", "Review reminder")}</h2>
        <p className="small">{tr("복습할 카드가 있는 날 하루 한 번 macOS 알림을 보냅니다. 앱의 서버가 켜져 있을 때만 보낼 수 있습니다.", "Sends one macOS notification a day on days with cards to review. It can be sent only while the app's server is running.")}</p>
        {settings && (
          <div className="srows">
            <label className="srow"><span>{tr("알림 보내기", "Send reminder")}</span>
              <input type="checkbox" role="switch" className="switch" checked={settings.notify.on} disabled={!saving} onChange={(e) => change({ ...settings, notify: { ...settings.notify, on: e.target.checked } })} />
            </label>
            <label className="srow"><span>{tr("보내는 시각", "Send at")}</span>
              <select className="depthsel" value={settings.notify.hour} disabled={!saving || !settings.notify.on} onChange={(e) => change({ ...settings, notify: { ...settings.notify, hour: Number(e.target.value) } })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{tr(`${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}시`, `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? "AM" : "PM"}`)}</option>)}
              </select>
            </label>
          </div>
        )}
        {settingsFailed && <p className="formfail" role="alert">{tr("설정을 저장하지 못했습니다.", "Could not save the settings.")}</p>}
      </section>

      <section className="sset" aria-labelledby="s-status">
        <h2 id="s-status">{tr("이 앱", "This app")}</h2>
        {status && (
          <dl className="kept">
            <div><dt>Claude Code</dt><dd>{ENGINE[status.engine]}</dd></div>
            <div><dt>{tr("저장", "Saving")}</dt><dd>{status.saving ? tr("진행 상태, 학습 기록, 복습 카드를 학습 폴더에 저장합니다.", "Progress, study records and review cards are saved in the study folder.") : tr("이 실행에서는 아무것도 저장하지 않습니다.", "Nothing is saved in this run.")}</dd></div>
            {status.folder && <div><dt>{tr("학습 폴더", "Study folder")}</dt><dd><code>{status.folder}</code></dd></div>}
          </dl>
        )}
        <p className="small">{tr("수업, 기록, 카드는 모두 학습 폴더의 파일입니다. 프로필과 답은 이 컴퓨터의 Claude Code에만 넘기고, Claude Code가 로그인한 계정으로 Anthropic에 보냅니다. 그 밖의 곳으로는 보내지 않습니다.", "Lessons, records and cards are all files in the study folder. Your profile and answers are handed only to Claude Code on this computer, which sends them to Anthropic under the account it is signed in to. They are sent nowhere else.")}</p>
      </section>
    </Page>
  );
}
