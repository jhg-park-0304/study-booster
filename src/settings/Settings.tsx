import { useEffect, useState } from "react";
import { Page } from "../app/Page.tsx";
import type { Settings as Stored } from "../server/profile.ts";
import { get, post } from "../tutor/client.ts";
import type { Status } from "../tutor/protocol.ts";
import { ProfileSetup } from "./ProfileSetup.tsx";

const ENGINE: Record<Status["engine"], string> = {
  on: "연결됨. 수업을 만들고 답을 읽습니다.",
  missing: "찾지 못했습니다. Claude Code를 설치하고 로그인한 뒤 이 창을 새로 고쳐 주세요.",
  "signed-out": "설치되어 있지만 로그인되어 있지 않습니다. 터미널에서 claude를 실행해 로그인한 뒤 이 창을 새로 고쳐 주세요.",
  off: "꺼져 있습니다. 답은 스스로 확인하는 방식으로 진행합니다.",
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
    <Page title="설정" fit className="settings">
      <section className="sset" aria-labelledby="s-profile">
        <h2 id="s-profile">프로필</h2>
        <p className="small">튜터가 수업을 쓰고 예시를 고를 때 읽습니다. 학습 폴더에 저장하고, 고치기 전 내용도 그대로 보관합니다.</p>
        {profile === undefined ? null : profile === null && saving ? <ProfileSetup onDone={() => { void readProfile(); onChanged(); }} /> : (
          <>
            <textarea className="answerbox profile" aria-labelledby="s-profile" rows={14} value={text} readOnly={!saving} spellCheck={false}
              onChange={(e) => { setText(e.target.value); setKept("idle"); }} />
            <div className="row acts">
              <button type="button" className="btn pri" disabled={!saving || kept === "busy" || text.trim() === "" || text === profile} onClick={saveProfile}>저장</button>
              {kept === "saved" && <span className="small" role="status">저장했습니다.</span>}
              {kept === "failed" && <span className="formfail" role="alert">저장하지 못했습니다.</span>}
              {!saving && status && <span className="small">저장하지 않는 실행이라 고칠 수 없습니다.</span>}
            </div>
          </>
        )}
      </section>

      <section className="sset" aria-labelledby="s-notify">
        <h2 id="s-notify">복습 알림</h2>
        <p className="small">복습할 카드가 있는 날 하루 한 번 macOS 알림을 보냅니다. 앱의 서버가 켜져 있을 때만 보낼 수 있습니다.</p>
        {settings && (
          <div className="srows">
            <label className="srow"><span>알림 보내기</span>
              <input type="checkbox" role="switch" className="switch" checked={settings.notify.on} disabled={!saving} onChange={(e) => change({ ...settings, notify: { ...settings.notify, on: e.target.checked } })} />
            </label>
            <label className="srow"><span>보내는 시각</span>
              <select className="depthsel" value={settings.notify.hour} disabled={!saving || !settings.notify.on} onChange={(e) => change({ ...settings, notify: { ...settings.notify, hour: Number(e.target.value) } })}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{h < 12 ? "오전" : "오후"} {h % 12 === 0 ? 12 : h % 12}시</option>)}
              </select>
            </label>
          </div>
        )}
        {settingsFailed && <p className="formfail" role="alert">설정을 저장하지 못했습니다.</p>}
      </section>

      <section className="sset" aria-labelledby="s-status">
        <h2 id="s-status">이 앱</h2>
        {status && (
          <dl className="kept">
            <div><dt>Claude Code</dt><dd>{ENGINE[status.engine]}</dd></div>
            <div><dt>저장</dt><dd>{status.saving ? "진행 상태, 학습 기록, 복습 카드를 학습 폴더에 저장합니다." : "이 실행에서는 아무것도 저장하지 않습니다."}</dd></div>
            {status.folder && <div><dt>학습 폴더</dt><dd><code>{status.folder}</code></dd></div>}
          </dl>
        )}
        <p className="small">수업, 기록, 카드는 모두 학습 폴더의 파일입니다. 프로필과 답은 이 컴퓨터의 Claude Code에만 넘기고, Claude Code가 로그인한 계정으로 Anthropic에 보냅니다. 그 밖의 곳으로는 보내지 않습니다.</p>
      </section>
    </Page>
  );
}
