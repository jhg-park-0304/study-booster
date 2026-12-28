/**
 * Draws the markdown a study record is written in: headings, paragraphs, quotes, lists and plain tables, with
 * bold and code inside a line. A record is written by the tutor, not by this app alone, so anything else in it
 * is shown as the text it is.
 */
import type { ReactNode } from "react";
import { Inline } from "../lesson/view/text.tsx";

type Item = { depth: number; text: string };
type Part =
  | { kind: "heading"; level: 2 | 3 | 4; text: string }
  | { kind: "para"; text: string }
  | { kind: "quote"; paras: string[] }
  | { kind: "list"; ordered: boolean; items: Item[] }
  | { kind: "table"; head: string[]; rows: string[][] };

const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function parse(text: string): Part[] {
  const parts: Part[] = [];
  const lines = text.replace(/\r/g, "").split("\n");
  for (let i = 0; i < lines.length;) {
    const line = lines[i]!;
    if (!line.trim()) { i++; continue; }
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) { parts.push({ kind: "heading", level: Math.min(4, Math.max(2, heading[1]!.length)) as 2 | 3 | 4, text: heading[2]!.trim() }); i++; continue; }
    if (/^\s*>/.test(line)) {
      const paras: string[] = [""];
      for (; i < lines.length && /^\s*>/.test(lines[i]!); i++) {
        const said = lines[i]!.replace(/^\s*>\s?/, "").trim();
        if (!said) { if (paras.at(-1)) paras.push(""); } else paras[paras.length - 1] = [paras.at(-1), said].filter(Boolean).join(" ");
      }
      parts.push({ kind: "quote", paras: paras.filter(Boolean) });
      continue;
    }
    const item = /^(\s*)([-*]|\d+[.)])\s+(.*)$/;
    if (item.test(line)) {
      const ordered = /^\s*\d/.test(line);
      const items: Item[] = [];
      for (; i < lines.length; i++) {
        const found = item.exec(lines[i]!);
        if (found) items.push({ depth: Math.min(2, Math.floor(found[1]!.length / 2)), text: found[3]!.trim() });
        // A line set in under an item goes on with it.
        else if (lines[i]!.trim() && /^\s{2,}/.test(lines[i]!) && items.length) items.at(-1)!.text += ` ${lines[i]!.trim()}`;
        else break;
      }
      parts.push({ kind: "list", ordered, items });
      continue;
    }
    if (/^\s*\|/.test(line) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-")) {
      const head = cells(line);
      const rows: string[][] = [];
      for (i += 2; i < lines.length && /^\s*\|/.test(lines[i]!); i++) rows.push(cells(lines[i]!));
      parts.push({ kind: "table", head, rows });
      continue;
    }
    const said: string[] = [];
    for (; i < lines.length && lines[i]!.trim() && !/^(#{1,6}\s|\s*>|\s*([-*]|\d+[.)])\s|\s*\|)/.test(lines[i]!); i++) said.push(lines[i]!.trim());
    if (said.length) parts.push({ kind: "para", text: said.join(" ") });
    else { parts.push({ kind: "para", text: line.trim() }); i++; }
  }
  return parts;
}

export function Markdown({ text }: { text: string }) {
  const draw = (part: Part, key: number): ReactNode => {
    switch (part.kind) {
      case "heading": { const H = `h${part.level}` as "h2" | "h3" | "h4"; return <H key={key}><Inline text={part.text} /></H>; }
      case "para": return <p key={key}><Inline text={part.text} /></p>;
      case "quote": return <blockquote key={key}>{part.paras.map((p, i) => <p key={i}><Inline text={p} /></p>)}</blockquote>;
      case "list": { const L = part.ordered ? "ol" : "ul"; return <L key={key}>{part.items.map((item, i) => <li key={i} className={item.depth ? `in${item.depth}` : undefined}><Inline text={item.text} /></li>)}</L>; }
      case "table": return (
        <div key={key} className="mdtable">
          <table>
            <thead><tr>{part.head.map((c, i) => <th key={i} scope="col"><Inline text={c} /></th>)}</tr></thead>
            <tbody>{part.rows.map((row, i) => <tr key={i}>{row.map((c, k) => <td key={k}><Inline text={c} /></td>)}</tr>)}</tbody>
          </table>
        </div>
      );
    }
  };
  return <div className="md">{parse(text).map(draw)}</div>;
}
