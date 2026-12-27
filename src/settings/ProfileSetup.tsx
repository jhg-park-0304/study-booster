import { useState } from "react";
import { tr } from "../lang.ts";
import { post } from "../tutor/client.ts";
import { LANGUAGE_LABEL, LanguagePick } from "./LanguagePick.tsx";

const KINDS = [tr("현업 엔지니어", "Working engineer"), tr("학생", "Student"), tr("이직·면접 준비", "Job change or interview prep")] as const;

/** The first run: a few things about the learner, enough for the tutor to pick examples and depths. The rest is added as lessons go. */
export function ProfileSetup({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]>(KINDS[0]);
  const [work, setWork] = useState("");
  const [goal, setGoal] = useState("");
  const [known, setKnown] = useState("");
  const [time, setTime] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");

  const save = () => {
    const section = (title: string, text: string) => (text.trim() ? `## ${title}\n\n${text.trim()}\n\n` : "");
    const text = tr(`# 학습자 프로필\n\n튜터가 수업을 만들고 답할 때 읽는 파일. 새로 알게 된 사실은 여기에 계속 추가한다.\n\n## 유형\n\n${kind}\n\n${section("하는 일", work)}${section("목표", goal)}${section("배경", known)}${section("쓸 수 있는 시간", time)}`, `# Learner profile\n\nThe file the tutor reads when it creates lessons and answers. New facts about the learner are added here as they come up.\n\n## Learner type\n\n${kind}\n\n${section("Work", work)}${section("Goal", goal)}${section("Background", known)}${section("Time available", time)}`);
    setState("busy");
    post("/api/profile", { text }).then(onDone, () => setState("failed"));
  };

  return (
    <form className="form setup" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="ff">
        <span className="flabel">{LANGUAGE_LABEL}</span>
        <LanguagePick saving />
      </div>
      <h2 className="formtitle">{tr("먼저, 어떤 일을 하시나요?", "First, what do you do?")}</h2>
      <p className="small">{tr("튜터가 예시를 고르고 개념마다 얼마나 깊이 갈지 정할 때 씁니다. 이 컴퓨터의 학습 폴더에 저장하고, 튜터(Claude Code)에게만 넘깁니다. 나중에 설정에서 고칠 수 있습니다.", "The tutor uses this to pick examples and decide how deep to go on each concept. It is saved in the study folder on this computer and handed only to the tutor (Claude Code). You can edit it later in Settings.")}</p>
      <div className="ff">
        <span className="flabel" id="kind-label">{tr("유형", "Learner type")}</span>
        <div className="seg" role="radiogroup" aria-labelledby="kind-label">
          {KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{k}</button>)}
        </div>
      </div>
      <label className="ff"><span className="flabel">{tr("하는 일", "Work")}</span>
        <textarea rows={3} value={work} onChange={(e) => setWork(e.target.value)} placeholder={tr("맡은 시스템과 자주 하는 일. 예: 주문 이벤트를 모아 분석용 table로 옮기는 batch 작업을 운영합니다.", "The systems you look after and what you often do. Example: I run batch jobs that collect order events and move them into tables for analysis.")} required />
      </label>
      <label className="ff"><span className="flabel">{tr("목표", "Goal")}</span>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder={tr("이 공부로 할 수 있게 되고 싶은 것", "What you want to be able to do after studying this")} />
      </label>
      <label className="ff"><span className="flabel">{tr("배경", "Background")}</span>
        <input value={known} onChange={(e) => setKnown(e.target.value)} placeholder={tr("이미 익숙한 것과 약하다고 느끼는 것", "What you already know well and where you feel weak")} />
      </label>
      <label className="ff"><span className="flabel">{tr("쓸 수 있는 시간", "Time available")}</span>
        <input value={time} onChange={(e) => setTime(e.target.value)} placeholder={tr("예: 평일 저녁 30분", "Example: 30 minutes on weekday evenings")} />
      </label>
      <div className="row acts">
        <button type="submit" className="btn pri" disabled={state === "busy" || work.trim() === ""}>{tr("저장하고 시작", "Save and start")}</button>
        {state === "failed" && <span className="formfail" role="alert">{tr("저장하지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.", "Could not save. Check that the app's server is running.")}</span>}
      </div>
    </form>
  );
}
