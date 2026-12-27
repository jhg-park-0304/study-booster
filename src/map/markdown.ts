/** Writes map.md, the map as a person reads it, from map.json. The file says so in its first lines and is never edited. */
import { tr } from "../lang.ts";
import { LAST_STAGE, type BookMap, type Concept } from "./schema.ts";

const depthLabel = (depth: Concept["depth"]) => (depth === "read" ? tr("원문 읽기", "read in the book") : depth);
const cell = (text: string) => text.replaceAll("|", "\\|");

export const statusLabel = (status: Concept["status"]) =>
  !status ? "—" : status.state === "todo" ? "todo" : status.state === "doing" ? `${tr("진행 중", "in progress")} (${status.stage}/${LAST_STAGE})` : status.date;

export const pagesLabel = (p: { from: number; to: number }) => (p.from === p.to ? tr(`${p.from}쪽`, `p. ${p.from}`) : tr(`${p.from}~${p.to}쪽`, `pp. ${p.from}–${p.to}`));

/** `notice` is the line that says where the file comes from; the import check leaves it out to compare with a hand-written map. */
export function renderMap(map: BookMap, notice = true): string {
  const out: string[] = [`# ${map.book.title} — ${tr("개념 지도", "Concept map")}`, ""];
  if (notice) out.push(tr(`> \`map.json\`에서 만든 문서다. 고칠 때는 \`map.json\`을 고치고 \`node scripts/map.ts render ${map.book.slug}\`를 실행한다.`, `> Made from \`map.json\`. To change it, edit \`map.json\` and run \`node scripts/map.ts render ${map.book.slug}\`.`), "");
  out.push(
    `- ${tr("저자", "Author")}: ${map.book.author}`,
    `- ${tr("기준 판본", "Edition")}: ${map.book.edition}`,
    `- ${tr("근거", "Basis")}: ${map.book.basis}`,
    ...(map.book.sources ? [`- ${tr("자료", "Material")}: ${map.book.sources.map((f) => `\`${f.file}\` (${tr(`${f.pages}쪽`, `${f.pages} page${f.pages === 1 ? "" : "s"}`)})`).join(", ")}`] : []),
    tr("- 깊이: `deep`은 원리와 trade-off까지, `skim`은 무엇인지와 언제 쓰는지, `skip`은 필요해질 때 그 자리에서 메운다.", "- Depth: `deep` goes as far as principles and trade-offs, `skim` covers what it is and when to use it, `skip` is filled in on the spot when it is needed."),
    ...map.notes.map((n) => `- ${n}`),
    "", tr("## 세션 계획", "## Session plan"), "",
  );
  if (map.plan.note) out.push(map.plan.note, "");
  out.push(tr("| 세션 | 개념 |", "| Session | Concepts |"), "|---|---|");
  map.plan.sessions.forEach((s, i) => out.push(`| ${i + 1} | ${[...s.concepts.map((c) => `\`${c}\``), ...(s.also ? [cell(s.also)] : [])].join(" · ")} |`));
  for (const part of map.parts) {
    if (part.title) out.push("", `## ${part.title}`);
    for (const chapter of part.chapters) {
      // A map made from files says where each concept is in them.
      const paged = chapter.concepts.some((c) => c.source);
      out.push("", tr(`### ${chapter.number}장. ${chapter.title}`, `### Chapter ${chapter.number}. ${chapter.title}`), "", `${tr("| slug | 개념 | 깊이 | 이유 | 상태 |", "| slug | Concept | Depth | Why | Status |")}${paged ? tr(" 자료 |", " Material |") : ""}`, `|---|---|---|---|---|${paged ? "---|" : ""}`);
      for (const c of chapter.concepts) out.push(`| \`${c.slug}\` | ${cell(c.title)} | ${depthLabel(c.depth)} | ${cell(c.why)} | ${statusLabel(c.status)} |${paged ? ` ${c.source ? `${cell(c.source.file)} ${pagesLabel(c.source)}` : "—"} |` : ""}`);
    }
  }
  return out.join("\n") + "\n";
}
