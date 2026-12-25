import { useState } from "react";
import { post } from "../tutor/client.ts";

const KINDS = ["현업 엔지니어", "학생", "이직·면접 준비"] as const;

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
    const text = `# 학습자 프로필\n\n튜터가 수업을 만들고 답할 때 읽는 파일. 새로 알게 된 사실은 여기에 계속 추가한다.\n\n## 유형\n\n${kind}\n\n${section("하는 일", work)}${section("목표", goal)}${section("배경", known)}${section("쓸 수 있는 시간", time)}`;
    setState("busy");
    post("/api/profile", { text }).then(onDone, () => setState("failed"));
  };

  return (
    <form className="form setup" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2 className="formtitle">먼저, 어떤 일을 하시나요?</h2>
      <p className="small">튜터가 예시를 고르고 개념마다 얼마나 깊이 갈지 정할 때 씁니다. 이 컴퓨터의 학습 폴더에 저장하고, 튜터(Claude Code)에게만 넘깁니다. 나중에 설정에서 고칠 수 있습니다.</p>
      <div className="ff">
        <span className="flabel" id="kind-label">유형</span>
        <div className="seg" role="radiogroup" aria-labelledby="kind-label">
          {KINDS.map((k) => <button key={k} type="button" role="radio" aria-checked={kind === k} onClick={() => setKind(k)}>{k}</button>)}
        </div>
      </div>
      <label className="ff"><span className="flabel">하는 일</span>
        <textarea rows={3} value={work} onChange={(e) => setWork(e.target.value)} placeholder="맡은 시스템과 자주 하는 일. 예: 주문 이벤트를 모아 분석용 table로 옮기는 batch 작업을 운영합니다." required />
      </label>
      <label className="ff"><span className="flabel">목표</span>
        <input value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="이 공부로 할 수 있게 되고 싶은 것" />
      </label>
      <label className="ff"><span className="flabel">배경</span>
        <input value={known} onChange={(e) => setKnown(e.target.value)} placeholder="이미 익숙한 것과 약하다고 느끼는 것" />
      </label>
      <label className="ff"><span className="flabel">쓸 수 있는 시간</span>
        <input value={time} onChange={(e) => setTime(e.target.value)} placeholder="예: 평일 저녁 30분" />
      </label>
      <div className="row acts">
        <button type="submit" className="btn pri" disabled={state === "busy" || work.trim() === ""}>저장하고 시작</button>
        {state === "failed" && <span className="formfail" role="alert">저장하지 못했습니다. 앱의 서버가 켜져 있는지 확인해 주세요.</span>}
      </div>
    </form>
  );
}
