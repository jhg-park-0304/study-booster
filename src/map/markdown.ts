/** Writes map.md, the map as a person reads it, from map.json. The file says so in its first lines and is never edited. */
import { LAST_STAGE, type BookMap, type Concept } from "./schema.ts";

const DEPTH_LABEL: Record<Concept["depth"], string> = { deep: "deep", skim: "skim", skip: "skip", read: "원문 읽기" };
const cell = (text: string) => text.replaceAll("|", "\\|");

export const statusLabel = (status: Concept["status"]) =>
  !status ? "—" : status.state === "todo" ? "todo" : status.state === "doing" ? `진행 중 (${status.stage}/${LAST_STAGE})` : status.date;

/** `notice` is the line that says where the file comes from; the import check leaves it out to compare with a hand-written map. */
export function renderMap(map: BookMap, notice = true): string {
  const out: string[] = [`# ${map.book.title} — 개념 지도`, ""];
  if (notice) out.push(`> \`map.json\`에서 만든 문서다. 고칠 때는 \`map.json\`을 고치고 \`node scripts/map.ts render ${map.book.slug}\`를 실행한다.`, "");
  out.push(
    `- 저자: ${map.book.author}`,
    `- 기준 판본: ${map.book.edition}`,
    `- 근거: ${map.book.basis}`,
    "- 깊이: `deep`은 원리와 trade-off까지, `skim`은 무엇인지와 언제 쓰는지, `skip`은 필요해질 때 그 자리에서 메운다.",
    ...map.notes.map((n) => `- ${n}`),
    "", "## 세션 계획", "",
  );
  if (map.plan.note) out.push(map.plan.note, "");
  out.push("| 세션 | 개념 |", "|---|---|");
  map.plan.sessions.forEach((s, i) => out.push(`| ${i + 1} | ${[...s.concepts.map((c) => `\`${c}\``), ...(s.also ? [cell(s.also)] : [])].join(" · ")} |`));
  for (const part of map.parts) {
    if (part.title) out.push("", `## ${part.title}`);
    for (const chapter of part.chapters) {
      out.push("", `### ${chapter.number}장. ${chapter.title}`, "", "| slug | 개념 | 깊이 | 이유 | 상태 |", "|---|---|---|---|---|");
      for (const c of chapter.concepts) out.push(`| \`${c.slug}\` | ${cell(c.title)} | ${DEPTH_LABEL[c.depth]} | ${cell(c.why)} | ${statusLabel(c.status)} |`);
    }
  }
  return out.join("\n") + "\n";
}
