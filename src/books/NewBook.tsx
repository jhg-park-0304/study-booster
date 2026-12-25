/**
 * Adding a book. The tutor teaches from what it knows of a book, not from the book's text, so the first thing
 * shown is how well it knows this one, with the table of contents as it remembers it for the learner to hold
 * against their copy. From the checked table of contents the tutor drafts the map; the learner changes depths
 * and order on the map screen afterwards.
 */
import { useEffect, useRef, useState } from "react";
import { Page, Waiting } from "../app/Page.tsx";
import type { Route } from "../app/route.ts";
import { DEPTH } from "../app/text.ts";
import type { Outline } from "../engine/outline.ts";
import { DEPTHS, STUDIED, type BookMap } from "../map/schema.ts";
import { get, post } from "../tutor/client.ts";
import type { Status } from "../tutor/protocol.ts";

type Toc = { title: string | null; chapters: { number: number; title: string }[] }[];

/** The table of contents as text the learner can edit: a part on a line starting with "#", a chapter as "3. Title". */
const tocText = (parts: Toc) => parts.map((p) => [...(p.title ? [`# ${p.title}`] : []), ...p.chapters.map((c) => `${c.number}. ${c.title}`)].join("\n")).join("\n\n");

function readToc(text: string): { parts: Toc } | { problem: string } {
  const parts: Toc = [];
  let last = 0;
  for (const [i, raw] of text.split("\n").entries()) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) { parts.push({ title: line.replace(/^#+\s*/, "") || null, chapters: [] }); continue; }
    const found = /^(\d{1,3})\s*[.)장:]?\s+(.+)$/.exec(line);
    if (!found) return { problem: `${i + 1}번째 줄을 읽지 못했습니다. 챕터는 “3. 제목”처럼, 부는 “# 제목”처럼 적어 주세요.` };
    const number = Number(found[1]);
    if (number <= last) return { problem: `${i + 1}번째 줄: 챕터 번호는 앞에서부터 커져야 합니다.` };
    last = number;
    if (!parts.length) parts.push({ title: null, chapters: [] });
    parts.at(-1)!.chapters.push({ number, title: found[2]!.trim() });
  }
  const filled = parts.filter((p) => p.chapters.length > 0);
  return filled.length ? { parts: filled } : { problem: "챕터를 한 개 이상 적어 주세요." };
}

const KNOWS: Record<Outline["knows"], string> = {
  well: "튜터가 잘 아는 책입니다.",
  partly: "튜터가 일부만 아는 책입니다.",
  no: "튜터가 알지 못하는 책입니다.",
};

type Props = { status: Status | null; go: (to: Route) => void; onCreated: () => void };

export function NewBook({ status, go, onCreated }: Props) {
  const [step, setStep] = useState<"ask" | "asking" | "toc" | "drafting" | "draft" | "saving">("ask");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [edition, setEdition] = useState("");
  const [outline, setOutline] = useState<Outline | null>(null);
  const [toc, setToc] = useState("");
  const [draft, setDraft] = useState<{ slug: string; map: BookMap } | null>(null);
  const [failure, setFailure] = useState("");
  const [profile, setProfile] = useState(true);
  const [since, setSince] = useState(0);
  const [, tick] = useState(0);
  const call = useRef<AbortController | null>(null);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => call.current?.abort(), []);
  useEffect(() => { get<{ text: string | null }>("/api/profile").then((p) => setProfile(p.text !== null), () => {}); }, []);
  // The minutes of a draft being written move on.
  useEffect(() => {
    if (step !== "drafting") return;
    const timer = setInterval(() => tick((n) => n + 1), 10_000);
    return () => clearInterval(timer);
  }, [step]);
  // Each step starts from its heading.
  useEffect(() => { if (step === "toc" || step === "draft") { scrollTo(0, 0); top.current?.focus({ preventScroll: true }); } }, [step]);

  const fail = (back: typeof step) => (e: Error) => { if (e.name === "AbortError") return; setFailure(e.message); setStep(back); };
  const ask = () => {
    setFailure("");
    setStep("asking");
    call.current = new AbortController();
    post<Outline & { slug: string }>("/api/books/outline", { title: title.trim(), author: author.trim() }, call.current.signal).then((found) => {
      setOutline(found);
      setTitle(found.title);
      setAuthor(found.author);
      setEdition(found.edition);
      setToc(tocText(found.parts));
      setStep("toc");
    }, fail("ask"));
  };
  const parsed = readToc(toc);
  const write = () => {
    if (!("parts" in parsed)) return;
    setFailure("");
    setStep("drafting");
    setSince(Date.now());
    call.current = new AbortController();
    post<{ slug: string; map: BookMap }>("/api/books/draft", { title: title.trim(), author: author.trim(), edition: edition.trim(), source: outline?.knows === "no" ? "learner" : "tutor", parts: parsed.parts }, call.current.signal)
      .then((made) => { setDraft(made); setStep("draft"); }, fail("toc"));
  };
  const keep = () => {
    if (!draft) return;
    setFailure("");
    setStep("saving");
    post<{ slug: string }>("/api/books", draft).then(({ slug }) => { onCreated(); go({ view: "map", book: slug }); }, fail("draft"));
  };

  if (status && status.engine !== "on") {
    return (
      <Page title="책 추가" fit>
        <div className="notice" role="status">
          <b>{status.engine === "missing" ? "Claude Code를 찾지 못했습니다." : status.engine === "signed-out" ? "Claude Code에 로그인되어 있지 않습니다." : "튜터가 꺼져 있습니다."}</b>
          <p>{status.engine === "off" ? "책의 개념 지도는 튜터가 만듭니다. 튜터를 켠 채로 앱을 다시 시작하면 책을 추가할 수 있습니다." : "책의 개념 지도는 튜터가 만듭니다. Claude Code를 설치하고 로그인한 뒤 이 창을 새로 고치면 책을 추가할 수 있습니다."}</p>
        </div>
      </Page>
    );
  }

  if (step === "ask" || step === "asking") {
    return (
      <Page title="책 추가" fit>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (title.trim() && step === "ask") ask(); }}>
          <h2 className="formtitle">어떤 책을 공부하시나요?</h2>
          <p className="small">튜터는 책의 원문 없이 자기가 아는 내용으로 가르칩니다. 그래서 먼저 이 책을 얼마나 아는지 확인하고, 목차를 보여 드립니다.</p>
          <label className="ff"><span className="flabel">제목</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: Domain-Driven Design" maxLength={300} required readOnly={step === "asking"} autoFocus />
          </label>
          <label className="ff"><span className="flabel">저자 <span className="opt">선택</span></span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder="같은 제목의 책이 여럿일 때 적어 주세요" maxLength={300} readOnly={step === "asking"} />
          </label>
          {failure && <p className="formfail" role="alert">책을 확인하지 못했습니다. {failure}</p>}
          {step === "asking"
            ? <div className="row acts"><Waiting>튜터가 이 책을 아는지 확인하고 있습니다. 십여 초 걸립니다</Waiting><button type="button" className="btn ghost" onClick={() => { call.current?.abort(); setStep("ask"); }}>취소</button></div>
            : <div className="row acts"><button type="submit" className="btn pri" disabled={!title.trim()}>확인</button></div>}
        </form>
      </Page>
    );
  }

  if (step === "toc" || step === "drafting") {
    const minutes = Math.floor((Date.now() - since) / 60_000);
    return (
      <Page title="책 추가" crumb="목차 확인" fit>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (step === "toc") write(); }}>
          <h2 className="formtitle" tabIndex={-1} ref={top}>{outline ? KNOWS[outline.knows] : ""}</h2>
          {outline?.note && <p>{outline.note}</p>}
          <p className="small">
            {outline?.knows === "no"
              ? "목차를 직접 입력하면 지도를 만들 수 있습니다. 다만 수업도 튜터가 아는 내용으로 쓰이므로, 모르는 책의 수업은 정확하지 않을 수 있습니다."
              : "가지고 계신 책의 목차와 비교해 다른 곳을 고쳐 주세요. 이 목차를 바탕으로 개념 지도를 만듭니다."}
          </p>
          <label className="ff"><span className="flabel">제목</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} required readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">저자</span><input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={300} required readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">판</span><input value={edition} onChange={(e) => setEdition(e.target.value)} maxLength={300} required placeholder="예: 1판(2017)" readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">목차</span>
            <textarea className="toc" rows={Math.min(24, Math.max(8, toc.split("\n").length + 1))} value={toc} onChange={(e) => setToc(e.target.value)} readOnly={step === "drafting"} spellCheck={false}
              placeholder={"# 1부 제목 (부가 없으면 생략)\n1. 첫 챕터 제목\n2. 둘째 챕터 제목"} />
          </label>
          <p className="small">한 줄에 챕터 하나를 “3. 제목”처럼, 부는 “# 제목”처럼 적습니다.</p>
          {!profile && <p className="small">프로필이 없어 개념의 깊이를 책 기준으로 정합니다. 설정에서 프로필을 쓰면 하는 일에 맞춰 정합니다.</p>}
          {"problem" in parsed && toc.trim() !== "" && <p className="formfail" role="alert">{parsed.problem}</p>}
          {failure && <p className="formfail" role="alert">지도를 만들지 못했습니다. {failure}</p>}
          {step === "drafting" ? (
            <div className="row acts">
              <Waiting>튜터가 개념 지도를 쓰고 있습니다. 1~3분 걸리고, 이 화면을 떠나면 중단됩니다{minutes > 0 ? ` · ${minutes}분째` : ""}</Waiting>
              <button type="button" className="btn ghost" onClick={() => { call.current?.abort(); setStep("toc"); }}>취소</button>
            </div>
          ) : (
            <div className="row acts">
              <button type="submit" className="btn pri" disabled={!("parts" in parsed) || !title.trim() || !author.trim() || !edition.trim()}>이 목차로 지도 만들기</button>
              <button type="button" className="btn ghost" onClick={() => { setFailure(""); setStep("ask"); }}>다른 책</button>
            </div>
          )}
        </form>
      </Page>
    );
  }

  const map = draft!.map;
  const all = map.parts.flatMap((p) => p.chapters.flatMap((c) => c.concepts));
  return (
    <Page title="책 추가" crumb="지도 초안" fit className="mapcol">
      <h2 className="formtitle" tabIndex={-1} ref={top}>{map.book.title}의 지도 초안</h2>
      <p>개념 {all.length}개 중 {all.filter((c) => STUDIED.includes(c.depth)).length}개를 {map.plan.sessions.length}회차에 나눠 공부합니다. {DEPTHS.map((d) => `${DEPTH[d]} ${all.filter((c) => c.depth === d).length}`).join(" · ")}</p>
      <p className="small">초안입니다. 책을 추가한 뒤 지도 화면에서 개념마다 깊이와 순서를 바꿀 수 있습니다.{map.plan.note ? ` ${map.plan.note}` : ""}</p>
      {map.parts.map((part, p) => (
        <section key={p} className="mpart">
          {part.title && <h2>{part.title}</h2>}
          {part.chapters.map((chapter) => (
            <section key={chapter.number} className="mch">
              <h3><span>{chapter.number}장</span> {chapter.title}</h3>
              <ul className="clist">
                {chapter.concepts.map((concept) => (
                  <li key={concept.slug} className={STUDIED.includes(concept.depth) ? "crow" : "crow off"}>
                    <span className={STUDIED.includes(concept.depth) ? "cmark" : "cmark none"} aria-hidden="true"><i /></span>
                    <div className="cwhat"><p className="ctitle">{concept.title}</p><p className="cwhy">{concept.why}</p></div>
                    <div className="cdo"><span className="depth">{DEPTH[concept.depth]}</span></div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {map.notes.length > 0 && <footer className="mnotes">{map.notes.map((note, i) => <p key={i}>{note}</p>)}</footer>}
      {failure && <p className="formfail" role="alert">책을 추가하지 못했습니다. {failure}</p>}
      <div className="row acts">
        <button type="button" className="btn pri" disabled={step === "saving"} onClick={keep}>책 추가</button>
        <button type="button" className="btn ghost" disabled={step === "saving"} onClick={() => { setFailure(""); setStep("toc"); }}>목차로 돌아가기</button>
      </div>
    </Page>
  );
}
