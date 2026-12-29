/**
 * Adding a book. The tutor teaches from what it knows of a book, not from the book's text, so the first thing
 * shown is how well it knows this one, with the table of contents as it remembers it for the learner to hold
 * against their copy. From the checked table of contents the tutor drafts the map; the learner changes depths
 * and order on the map screen afterwards.
 *
 * Lecture slides and notes are not something the tutor can know. Those are put in as PDF files, and the map is
 * drafted from their text: there is no table of contents to check, because nothing comes from memory.
 */
import { useEffect, useRef, useState } from "react";
import { Page, Waiting } from "../app/Page.tsx";
import type { Route } from "../app/route.ts";
import { DEPTH } from "../app/text.ts";
import type { Outline } from "../engine/outline.ts";
import { tr } from "../lang.ts";
import { DEPTHS, STUDIED, type BookMap } from "../map/schema.ts";
import { pagesLabel } from "../map/markdown.ts";
import { get, post, sendFile, TutorError } from "../tutor/client.ts";
import { FILE_MAX_MB, FILES_MAX } from "../tutor/limits.ts";
import type { Status } from "../tutor/protocol.ts";

const XIcon = () => <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>;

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
    if (!found) return { problem: tr(`${i + 1}번째 줄을 읽지 못했습니다. 챕터는 “3. 제목”처럼, 부는 “# 제목”처럼 적어 주세요.`, `Line ${i + 1} could not be read. Write a chapter like “3. Title” and a part like “# Title”.`) };
    const number = Number(found[1]);
    if (number <= last) return { problem: tr(`${i + 1}번째 줄: 챕터 번호는 앞에서부터 커져야 합니다.`, `Line ${i + 1}: chapter numbers must go up from the top.`) };
    last = number;
    if (!parts.length) parts.push({ title: null, chapters: [] });
    parts.at(-1)!.chapters.push({ number, title: found[2]!.trim() });
  }
  const filled = parts.filter((p) => p.chapters.length > 0);
  return filled.length ? { parts: filled } : { problem: tr("챕터를 한 개 이상 적어 주세요.", "Write at least one chapter.") };
}

const KNOWS: Record<Outline["knows"], string> = {
  well: tr("튜터가 잘 아는 책입니다.", "The tutor knows this book well."),
  partly: tr("튜터가 일부만 아는 책입니다.", "The tutor knows only part of this book."),
  no: tr("튜터가 알지 못하는 책입니다.", "The tutor does not know this book."),
};

const FILE_MAX = FILE_MAX_MB * 1024 * 1024;
/** Files in the order a person would number them: 2 before 10. */
const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)}MB` : `${Math.max(1, Math.round(bytes / 1024))}KB`);
const isPdf = (file: File) => file.type === "application/pdf" || /\.pdf$/i.test(file.name);

type Props = { status: Status | null; go: (to: Route) => void; onCreated: () => void };

export function NewBook({ status, go, onCreated }: Props) {
  const [step, setStep] = useState<"ask" | "asking" | "toc" | "drafting" | "draft" | "saving">("ask");
  /** What is studied from: a published book the tutor knows, or files the learner puts in. */
  const [from, setFrom] = useState<"book" | "files">("book");
  const [files, setFiles] = useState<File[]>([]);
  const [fileNote, setFileNote] = useState("");
  /** While the files go in: how many are in. After that the tutor is writing. */
  const [sent, setSent] = useState<number | null>(null);
  const [source, setSource] = useState<string | undefined>(undefined);
  /** What the server already has, so that trying again after a failure goes on from there instead of sending it all again. */
  const held = useRef<{ id: string; files: File[] } | null>(null);
  const [over, setOver] = useState(false);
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
    if (step !== "drafting" && !(step === "asking" && from === "files")) return;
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
    post<{ slug: string }>("/api/books", from === "files" ? { ...draft, source } : draft).then(({ slug }) => { onCreated(); go({ view: "map", book: slug }); }, fail("draft"));
  };
  const choose = (chosen: File[]) => {
    const pdfs = chosen.filter(isPdf), fit = pdfs.filter((f) => f.size <= FILE_MAX);
    // Files chosen together come in whatever order the system hands them over; lectures are numbered in their names.
    const fresh = fit.filter((f) => !files.some((g) => g.name === f.name && g.size === f.size)).sort((a, b) => byName.compare(a.name, b.name));
    const next = [...files, ...fresh].slice(0, FILES_MAX);
    setFiles(next);
    setFileNote(pdfs.length < chosen.length ? tr("PDF 파일만 올릴 수 있습니다.", "Only PDF files can be uploaded.") : fit.length < pdfs.length ? tr(`${FILE_MAX_MB}MB가 넘는 파일은 뺐습니다.`, `Files over ${FILE_MAX_MB}MB were left out.`) : files.length + fresh.length > FILES_MAX ? tr(`한 번에 ${FILES_MAX}개까지 올릴 수 있습니다.`, `You can upload up to ${FILES_MAX} files at a time.`) : "");
  };
  // The files go in one after another, then the tutor drafts the map from their text.
  const read = async () => {
    setFailure("");
    setStep("asking");
    setSince(Date.now());
    const signal = (call.current = new AbortController()).signal;
    try {
      const before = held.current;
      const kept = before && before.files.length <= files.length && before.files.every((f, i) => f === files[i]) ? before : null;
      let id = kept?.id;
      const there = kept?.files.length ?? 0;
      setSent(there);
      for (const [i, file] of files.entries()) {
        if (i < there) continue;
        try { id = (await sendFile(file, id, signal)).id; held.current = { id, files: files.slice(0, i + 1) }; }
        // A file cut off on the way may or may not have gone in, so the set is not gone on with. One turned away has not.
        catch (e) { if (!(e instanceof TutorError) || e.kind === "unreachable") held.current = null; if ((e as Error).name !== "AbortError") (e as Error).message = `‘${file.name}’: ${(e as Error).message}`; throw e; }
        setSent(i + 1);
      }
      setSource(id);
      setSent(null);
      const made = await post<{ slug: string; map: BookMap }>("/api/books/draft-from-files", { source: id, title: title.trim() }, signal);
      setDraft(made);
      setStep("draft");
    } catch (e) {
      if (e instanceof TutorError && e.reason === "gone") held.current = null;
      fail("ask")(e as Error);
    }
  };

  if (status && status.engine !== "on") {
    return (
      <Page title={tr("책 추가", "Add book")} fit>
        <div className="notice" role="status">
          <b>{status.engine === "missing" ? tr("Claude Code를 찾지 못했습니다.", "Claude Code was not found.") : status.engine === "signed-out" ? tr("Claude Code에 로그인되어 있지 않습니다.", "You are not signed in to Claude Code.") : tr("튜터가 꺼져 있습니다.", "The tutor is off.")}</b>
          <p>{status.engine === "off" ? tr("책의 개념 지도는 튜터가 만듭니다. 튜터를 켠 채로 앱을 다시 시작하면 책을 추가할 수 있습니다.", "The tutor creates a book's concept map. Restart the app with the tutor on and you can add a book.") : tr("책의 개념 지도는 튜터가 만듭니다. Claude Code를 설치하고 로그인한 뒤 이 창을 새로 고치면 책을 추가할 수 있습니다.", "The tutor creates a book's concept map. Install Claude Code, sign in, then reload this window and you can add a book.")}</p>
        </div>
      </Page>
    );
  }

  const kinds = (
    <div className="seg" role="group" aria-label={tr("무엇으로 공부할지", "What to study from")}>
      <button type="button" aria-pressed={from === "book"} disabled={step !== "ask"} onClick={() => { setFrom("book"); setFailure(""); }}>{tr("책", "Book")}</button>
      <button type="button" aria-pressed={from === "files"} disabled={step !== "ask"} onClick={() => { setFrom("files"); setFailure(""); }}>{tr("PDF 자료", "PDF material")}</button>
    </div>
  );

  if ((step === "ask" || step === "asking") && from === "files") {
    const minutes = Math.floor((Date.now() - since) / 60_000);
    return (
      <Page title={tr("책 추가", "Add book")} fit>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (files.length && step === "ask") read(); }}>
          <h2 className="formtitle">{tr("어떤 자료로 공부하시나요?", "What material are you studying from?")}</h2>
          {kinds}
          <p className="small">{tr("강의 슬라이드나 강의 노트처럼 튜터가 미리 알 수 없는 자료는 PDF로 올립니다. 튜터가 자료의 글을 읽고 개념 지도를 만들고, 수업도 그 자료를 읽고 씁니다. 파일은 이 컴퓨터의 학습 폴더에 보관하고, 내용은 Claude Code를 거쳐 Anthropic에만 전달됩니다.", "Material the tutor cannot know in advance, such as lecture slides or lecture notes, is uploaded as PDF. The tutor reads the text of the material to create the concept map, and reads it again to write each lesson. The files are kept in the study folder on this computer, and their content goes only to Anthropic, through Claude Code.")}</p>
          <div className="ff">
            <span className="flabel" id="files-label">{tr("PDF 파일", "PDF files")}</span>
            <label className={over ? "drop over" : "drop"} aria-disabled={step === "asking" || undefined}
              onDragOver={(e) => { e.preventDefault(); if (step === "ask") setOver(true); }} onDragLeave={() => setOver(false)}
              onDrop={(e) => { e.preventDefault(); setOver(false); if (step === "ask") choose([...e.dataTransfer.files]); }}>
              <input type="file" className="sr" accept="application/pdf,.pdf" multiple disabled={step === "asking"} aria-labelledby="files-label"
                onChange={(e) => { choose([...(e.target.files ?? [])]); e.target.value = ""; }} />
              <b>{tr("파일 고르기", "Choose files")}</b>
              <span>{tr(`여기에 끌어다 놓아도 됩니다 · 여러 개면 이름 순서로 놓입니다 · ${FILES_MAX}개까지`, `Or drop them here · several files are put in name order · up to ${FILES_MAX}`)}</span>
            </label>
            {files.length > 1 && (
              <p className="small filesum">
                <span>{tr(`${files.length}개 · ${sizeText(files.reduce((n, f) => n + f.size, 0))}`, `${files.length} files · ${sizeText(files.reduce((n, f) => n + f.size, 0))}`)}</span>
                {step === "ask" && <button type="button" className="link" onClick={() => { setFiles([]); setFileNote(""); }}>{tr("모두 빼기", "Remove all")}</button>}
              </p>
            )}
            {files.length > 0 && (
              <ul className="filelist">
                {files.map((file, i) => (
                  <li key={`${file.name}-${file.size}`}>
                    <span className="fnum">{i + 1}</span>
                    <span className="fname">{file.name}</span>
                    <span className="fsize">{step === "asking" && sent !== null ? (i < sent ? tr("올림", "Uploaded") : i === sent ? tr("올리는 중", "Uploading") : sizeText(file.size)) : sizeText(file.size)}</span>
                    {step === "ask" && <button type="button" className="tool" aria-label={tr(`${file.name} 빼기`, `Remove ${file.name}`)} title={tr("빼기", "Remove")} onClick={() => { setFiles(files.filter((f) => f !== file)); setFileNote(""); }}><XIcon /></button>}
                  </li>
                ))}
              </ul>
            )}
            {fileNote && <p className="small" role="status">{fileNote}</p>}
          </div>
          <label className="ff"><span className="flabel">{tr("제목", "Title")} <span className="opt">{tr("선택", "Optional")}</span></span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("비워 두면 자료에 적힌 제목을 씁니다", "Leave blank to use the title written in the material")} maxLength={300} readOnly={step === "asking"} />
          </label>
          <p className="small">{tr("글자를 선택할 수 있는 PDF만 읽습니다. 스캔본은 읽지 못합니다. 그림과 그림으로 된 수식은 지도를 만들 때는 보지 못하고, 수업을 쓸 때 튜터가 해당 쪽을 직접 봅니다.", "Only PDFs with selectable text can be read. Scanned PDFs cannot. Figures, and formulas that are images, are not seen when the map is created; the tutor looks at those pages directly when it writes a lesson.")}</p>
          {!profile && <p className="small">{tr("프로필이 없어 개념의 깊이를 자료 기준으로 정합니다. 설정에서 프로필을 쓰면 하는 일에 맞춰 정합니다.", "There is no profile, so each concept's depth is set from the material alone. Write a profile in Settings and the depth is set to fit your work.")}</p>}
          {failure && <p className="formfail" role="alert">{tr("지도를 만들지 못했습니다.", "Could not create the map.")} {failure}</p>}
          {step === "asking" ? (
            <div className="row acts">
              <Waiting>{sent !== null ? tr(`파일을 올리고 글을 읽는 중입니다 · ${sent}/${files.length}`, `Uploading the files and reading their text · ${sent}/${files.length}`) : tr(`튜터가 자료를 읽고 개념 지도를 쓰고 있습니다. ${files.length > 12 ? "3~8분" : "1~3분"} 걸리고, 이 화면을 떠나면 중단됩니다${minutes > 0 ? ` · ${minutes}분째` : ""}`, `The tutor is reading the material and writing the concept map. It takes ${files.length > 12 ? "3–8" : "1–3"} minutes, and stops if you leave this screen${minutes > 0 ? ` · ${minutes} min so far` : ""}`)}</Waiting>
              <button type="button" className="btn ghost" onClick={() => { call.current?.abort(); setStep("ask"); }}>{tr("취소", "Cancel")}</button>
            </div>
          ) : (
            <div className="row acts"><button type="submit" className="btn pri" disabled={!files.length}>{tr("이 자료로 지도 만들기", "Create map from this material")}</button></div>
          )}
        </form>
      </Page>
    );
  }

  if (step === "ask" || step === "asking") {
    return (
      <Page title={tr("책 추가", "Add book")} fit>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (title.trim() && step === "ask") ask(); }}>
          <h2 className="formtitle">{tr("어떤 책을 공부하시나요?", "Which book are you studying?")}</h2>
          {kinds}
          <p className="small">{tr("튜터는 책의 원문 없이 자기가 아는 내용으로 가르칩니다. 그래서 먼저 이 책을 얼마나 아는지 확인하고, 목차를 보여 드립니다.", "The tutor teaches from what it knows of the book, without the book's text. So it first checks how well it knows this book, then shows you the table of contents.")}</p>
          <label className="ff"><span className="flabel">{tr("제목", "Title")}</span>
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("예: Domain-Driven Design", "e.g. Domain-Driven Design")} maxLength={300} required readOnly={step === "asking"} autoFocus />
          </label>
          <label className="ff"><span className="flabel">{tr("저자", "Author")} <span className="opt">{tr("선택", "Optional")}</span></span>
            <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder={tr("같은 제목의 책이 여럿일 때 적어 주세요", "Fill in when several books share this title")} maxLength={300} readOnly={step === "asking"} />
          </label>
          {failure && <p className="formfail" role="alert">{tr("책을 확인하지 못했습니다.", "Could not check the book.")} {failure}</p>}
          {step === "asking"
            ? <div className="row acts"><Waiting>{tr("튜터가 이 책을 아는지 확인하고 있습니다. 십여 초 걸립니다", "The tutor is checking whether it knows this book. It takes ten seconds or so")}</Waiting><button type="button" className="btn ghost" onClick={() => { call.current?.abort(); setStep("ask"); }}>{tr("취소", "Cancel")}</button></div>
            : <div className="row acts"><button type="submit" className="btn pri" disabled={!title.trim()}>{tr("확인", "Check")}</button></div>}
        </form>
      </Page>
    );
  }

  if (step === "toc" || step === "drafting") {
    const minutes = Math.floor((Date.now() - since) / 60_000);
    return (
      <Page title={tr("책 추가", "Add book")} crumb={tr("목차 확인", "Check the table of contents")} fit>
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (step === "toc") write(); }}>
          <h2 className="formtitle" tabIndex={-1} ref={top}>{outline ? KNOWS[outline.knows] : ""}</h2>
          {outline?.note && <p>{outline.note}</p>}
          <p className="small">
            {outline?.knows === "no"
              ? tr("목차를 직접 입력하면 지도를 만들 수 있습니다. 다만 수업도 튜터가 아는 내용으로 쓰이므로, 모르는 책의 수업은 정확하지 않을 수 있습니다.", "Type in the table of contents yourself and a map can be created. But lessons are also written from what the tutor knows, so lessons on a book it does not know may be inaccurate.")
              : tr("가지고 계신 책의 목차와 비교해 다른 곳을 고쳐 주세요. 이 목차를 바탕으로 개념 지도를 만듭니다.", "Compare this with the table of contents in your copy and fix anything that differs. The concept map is created from this table of contents.")}
          </p>
          <label className="ff"><span className="flabel">{tr("제목", "Title")}</span><input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} required readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">{tr("저자", "Author")}</span><input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={300} required readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">{tr("판", "Edition")}</span><input value={edition} onChange={(e) => setEdition(e.target.value)} maxLength={300} required placeholder={tr("예: 1판(2017)", "e.g. 1st edition (2017)")} readOnly={step === "drafting"} /></label>
          <label className="ff"><span className="flabel">{tr("목차", "Table of contents")}</span>
            <textarea className="toc" rows={Math.min(24, Math.max(8, toc.split("\n").length + 1))} value={toc} onChange={(e) => setToc(e.target.value)} readOnly={step === "drafting"} spellCheck={false}
              placeholder={tr("# 1부 제목 (부가 없으면 생략)\n1. 첫 챕터 제목\n2. 둘째 챕터 제목", "# Part 1 title (leave out if the book has no parts)\n1. First chapter title\n2. Second chapter title")} />
          </label>
          <p className="small">{tr("한 줄에 챕터 하나를 “3. 제목”처럼, 부는 “# 제목”처럼 적습니다.", "Write one chapter per line, like “3. Title”, and a part like “# Title”.")}</p>
          {!profile && <p className="small">{tr("프로필이 없어 개념의 깊이를 책 기준으로 정합니다. 설정에서 프로필을 쓰면 하는 일에 맞춰 정합니다.", "There is no profile, so each concept's depth is set from the book alone. Write a profile in Settings and the depth is set to fit your work.")}</p>}
          {"problem" in parsed && toc.trim() !== "" && <p className="formfail" role="alert">{parsed.problem}</p>}
          {failure && <p className="formfail" role="alert">{tr("지도를 만들지 못했습니다.", "Could not create the map.")} {failure}</p>}
          {step === "drafting" ? (
            <div className="row acts">
              <Waiting>{tr("튜터가 개념 지도를 쓰고 있습니다. 1~3분 걸리고, 이 화면을 떠나면 중단됩니다", "The tutor is writing the concept map. It takes 1–3 minutes, and stops if you leave this screen")}{minutes > 0 ? tr(` · ${minutes}분째`, ` · ${minutes} min so far`) : ""}</Waiting>
              <button type="button" className="btn ghost" onClick={() => { call.current?.abort(); setStep("toc"); }}>{tr("취소", "Cancel")}</button>
            </div>
          ) : (
            <div className="row acts">
              <button type="submit" className="btn pri" disabled={!("parts" in parsed) || !title.trim() || !author.trim() || !edition.trim()}>{tr("이 목차로 지도 만들기", "Create map from this table of contents")}</button>
              <button type="button" className="btn ghost" onClick={() => { setFailure(""); setStep("ask"); }}>{tr("다른 책", "Another book")}</button>
            </div>
          )}
        </form>
      </Page>
    );
  }

  const map = draft!.map;
  const all = map.parts.flatMap((p) => p.chapters.flatMap((c) => c.concepts));
  return (
    <Page title={tr("책 추가", "Add book")} crumb={tr("지도 초안", "Draft map")} fit className="mapcol">
      <h2 className="formtitle" tabIndex={-1} ref={top}>{tr(`${map.book.title}의 지도 초안`, `Draft map of ${map.book.title}`)}</h2>
      <p>{tr(`개념 ${all.length}개 중 ${all.filter((c) => STUDIED.includes(c.depth)).length}개를 ${map.plan.sessions.length}회차에 나눠 공부합니다.`, `You study ${all.filter((c) => STUDIED.includes(c.depth)).length} of ${all.length} concept${all.length === 1 ? "" : "s"} over ${map.plan.sessions.length} session${map.plan.sessions.length === 1 ? "" : "s"}.`)} {DEPTHS.map((d) => `${DEPTH[d]} ${all.filter((c) => c.depth === d).length}`).join(" · ")}</p>
      <p className="small">{tr("초안입니다. 책을 추가한 뒤 지도 화면에서 개념마다 깊이와 순서를 바꿀 수 있습니다.", "This is a draft. After you add the book, you can change each concept's depth and order on the map screen.")}{map.plan.note ? ` ${map.plan.note}` : ""}</p>
      {map.book.sources && <p className="small">{tr("자료:", "Material:")} {map.book.sources.map((f) => tr(`${f.file} (${f.pages}쪽)`, `${f.file} (${f.pages} page${f.pages === 1 ? "" : "s"})`)).join(", ")}. {tr("개념마다 적힌 쪽이 그 수업의 근거가 됩니다.", "The pages given for each concept are what its lesson is based on.")}</p>}
      {map.parts.map((part, p) => (
        <section key={p} className="mpart">
          {part.title && <h2>{part.title}</h2>}
          {part.chapters.map((chapter) => (
            <section key={chapter.number} className="mch">
              <h3><span>{tr(`${chapter.number}장`, `Chapter ${chapter.number}`)}</span> {chapter.title}</h3>
              <ul className="clist">
                {chapter.concepts.map((concept) => (
                  <li key={concept.slug} className={STUDIED.includes(concept.depth) ? "crow" : "crow off"}>
                    <span className={STUDIED.includes(concept.depth) ? "cmark" : "cmark none"} aria-hidden="true"><i /></span>
                    <div className="cwhat">
                      <p className="ctitle">{concept.title}</p><p className="cwhy">{concept.why}</p>
                      {concept.source && <p className="cmeta">{(map.book.sources?.length ?? 0) > 1 ? `${concept.source.file} · ` : ""}{pagesLabel(concept.source)}</p>}
                    </div>
                    <div className="cdo"><span className="depth">{DEPTH[concept.depth]}</span></div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </section>
      ))}
      {map.notes.length > 0 && <footer className="mnotes">{map.notes.map((note, i) => <p key={i}>{note}</p>)}</footer>}
      {failure && <p className="formfail" role="alert">{tr("책을 추가하지 못했습니다.", "Could not add the book.")} {failure}</p>}
      <div className="row acts">
        <button type="button" className="btn pri" disabled={step === "saving"} onClick={keep}>{tr("책 추가", "Add book")}</button>
        <button type="button" className="btn ghost" disabled={step === "saving"} onClick={() => { setFailure(""); setStep(from === "files" ? "ask" : "toc"); }}>{from === "files" ? tr("자료 다시 고르기", "Choose material again") : tr("목차로 돌아가기", "Back to the table of contents")}</button>
      </div>
    </Page>
  );
}
