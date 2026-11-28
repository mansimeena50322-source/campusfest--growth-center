"use client";
import React from "react";
import { Tag } from "./ui";

/** Minimal, safe markdown renderer (no HTML injection): paragraphs, headings, lists, tables, **bold**, `code`, [A]/[S] tags. */
function inline(text: string, key: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\[A\]|\[S\])/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const t = m[0];
    if (t === "[A]") out.push(<Tag key={`${key}-${i++}`} kind="A" short />);
    else if (t === "[S]") out.push(<Tag key={`${key}-${i++}`} kind="S" short />);
    else if (t.startsWith("**")) out.push(<strong key={`${key}-${i++}`} className="font-semibold text-slate-900">{inline(t.slice(2, -2), `${key}b${i}`)}</strong>);
    else out.push(<code key={`${key}-${i++}`} className="rounded bg-slate-100 px-1 text-[12px]">{t.slice(1, -1)}</code>);
    last = m.index + t.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
        const cells = lines[i].trim().slice(1, -1).split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells);
        i++;
      }
      const [head, ...body] = rows;
      blocks.push(
        <div key={k++} className="my-2 overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="border-b border-slate-200">{head.map((h, j) => <th key={j} className="px-1.5 py-1 font-semibold text-slate-700">{inline(h, `h${k}${j}`)}</th>)}</tr>
            </thead>
            <tbody>
              {body.map((r, ri) => (
                <tr key={ri} className="border-b border-slate-100">{r.map((c, j) => <td key={j} className="px-1.5 py-1 tabular-nums">{inline(c, `c${k}${ri}${j}`)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^#{1,4}\s/.test(line)) {
      blocks.push(<p key={k++} className="mt-2 font-semibold text-slate-900">{inline(line.replace(/^#{1,4}\s/, ""), `hd${k}`)}</p>);
      i++;
      continue;
    }
    if (/^\s*([-*•]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*•]|\d+\.)\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*([-*•]|\d+\.)\s+/, ""));
        i++;
      }
      const L = ordered ? "ol" : "ul";
      blocks.push(
        React.createElement(L, { key: k++, className: `my-1 space-y-0.5 pl-5 ${ordered ? "list-decimal" : "list-disc"}` },
          items.map((it, j) => <li key={j}>{inline(it, `li${k}${j}`)}</li>)),
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^\s*([-*•]|\d+\.)\s+/.test(lines[i]) && !/^\s*\|/.test(lines[i]) && !/^#{1,4}\s/.test(lines[i])) {
      para.push(lines[i]);
      i++;
    }
    blocks.push(<p key={k++} className="my-1">{inline(para.join(" "), `p${k}`)}</p>);
  }
  return <div className="text-[13px] leading-relaxed text-slate-700">{blocks}</div>;
}
