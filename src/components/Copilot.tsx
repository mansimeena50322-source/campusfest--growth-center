"use client";
import { useEffect, useRef, useState } from "react";
import { Bot, ChevronDown, ChevronRight, Send, Trash2, Wrench, X } from "lucide-react";
import { useApp } from "./store";
import { Markdown } from "./Markdown";
import { ActionCard, type Pending } from "./ActionCard";
import { fmtDate } from "./ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
type ToolCall = { name: string; input: any; ok: boolean; ms: number; error?: string };
type Turn = { role: "user" | "assistant"; content: string; tools?: ToolCall[]; pending?: Pending[]; asOf?: string; error?: boolean; note?: boolean };

const SUGGESTIONS = [
  "How much cash have we collected so far?",
  "Which deals are stalled in Negotiating, and who owns them?",
  "Compare warm vs cold channels. What should we stop?",
  "Are we on track for the partnership target?",
  "Create follow-up tasks for every deal stalled more than 6 days",
  "What changed between 15 Mar and 11 Apr?",
  "What is our sponsor NPS?",
];

function ToolTrace({ tools }: { tools: ToolCall[] }) {
  const [open, setOpen] = useState(false);
  if (!tools?.length) return null;
  return (
    <div className="mt-1.5">
      <button onClick={() => setOpen(!open)} className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-slate-800">
        {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
        <Wrench size={11} /> Computed with {tools.length} database tool call{tools.length > 1 ? "s" : ""}
      </button>
      {open && (
        <ul className="mt-1 space-y-0.5 rounded-md bg-slate-50 p-2 font-mono text-[10.5px] text-slate-600">
          {tools.map((t, i) => (
            <li key={i} className={t.ok ? "" : "text-red-700"}>
              {t.ok ? "✓" : "✗"} {t.name}({Object.entries(t.input ?? {}).filter(([k]) => k !== "tasks").map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ")}
              {t.input?.tasks ? `tasks=[${t.input.tasks.length}]` : ""}) · {t.ms}ms{t.error ? ` · ${t.error}` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function CopilotPanel() {
  const { asOf, copilotOpen, setCopilotOpen, pendingQuestion, clearPendingQuestion } = useApp();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<{ configured: boolean; provider: string | null; model: string | null } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetch("/api/meta").then((r) => r.json()).then((m) => setInfo(m.copilot)).catch(() => {});
    try {
      const saved = sessionStorage.getItem("cf.chat");
      if (saved) setTurns(JSON.parse(saved));
    } catch {}
  }, []);
  useEffect(() => {
    try {
      sessionStorage.setItem("cf.chat", JSON.stringify(turns.slice(-40)));
    } catch {}
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);
  useEffect(() => {
    if (pendingQuestion && !busy) {
      ask(pendingQuestion);
      clearPendingQuestion();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuestion]);

  async function ask(q: string) {
    const text = q.trim();
    if (!text || busy) return;
    const next: Turn[] = [...turns, { role: "user", content: text, asOf }];
    setTurns(next);
    setInput("");
    setBusy(true);
    try {
      const history = next.filter((t) => !t.error).map((t) => ({ role: t.role, content: t.content }));
      const r = await fetch("/api/copilot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ asOf, messages: history }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `HTTP ${r.status}`);
      setTurns((t) => [...t, { role: "assistant", content: j.reply || "(no reply)", tools: j.tool_calls, pending: j.pending_actions, asOf: j.as_of }]);
    } catch (e: any) {
      setTurns((t) => [...t, { role: "assistant", content: e.message, error: true }]);
    } finally {
      setBusy(false);
    }
  }

  function onResolved(p: Pending, status: string, result: any) {
    setTurns((t) => t.map((turn) => (turn.pending?.some((x) => x.id === p.id)
      ? { ...turn, pending: turn.pending.map((x) => (x.id === p.id ? { ...x, status } : x)) } : turn)));
    const note = status === "done"
      ? `[User confirmed action ${p.id}: ${p.summary}. Result: ${JSON.stringify(result)}. The database has changed; re-query before quoting numbers.]`
      : `[User cancelled action ${p.id}: ${p.summary}. Nothing was written.]`;
    setTurns((t) => [...t, { role: "user", content: note, note: true }]);
  }

  if (!copilotOpen) return null;
  return (
    <aside className="fixed inset-y-0 right-0 z-30 flex w-full max-w-[440px] flex-col border-l border-slate-200 bg-white shadow-xl lg:sticky lg:top-0 lg:h-screen lg:shadow-none">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Bot size={16} /> Growth Analyst & Copilot</div>
          <div className="text-[11px] text-slate-500">
            {info?.configured ? `${info.provider} · ${info.model}` : "AI not configured"} · answers as of <b>{fmtDate(asOf)}</b>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button title="Clear chat" onClick={() => setTurns([])} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><Trash2 size={15} /></button>
          <button title="Close" onClick={() => setCopilotOpen(false)} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><X size={16} /></button>
        </div>
      </header>
      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {turns.length === 0 && (
          <div className="space-y-3">
            <p className="text-[13px] text-slate-600">
              I answer from the live database at the selected date. I run every calculation as a database tool call, label figures as <b>Actual</b> or <b>Simulated</b>, and
              ask you to confirm before I change anything.
            </p>
            {info && !info.configured && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-2 text-xs text-amber-900">
                Set <code>ANTHROPIC_API_KEY</code> (or <code>GEMINI_API_KEY</code>) in the deployment to enable the copilot.
              </p>
            )}
            <div className="flex flex-wrap gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button key={s} onClick={() => ask(s)} className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-left text-xs text-slate-700 hover:border-slate-400">{s}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) =>
          t.note ? (
            <p key={i} className="text-center text-[11px] italic text-slate-400">{t.content.startsWith("[User confirmed") ? "✓ Action confirmed and saved" : "Action cancelled"}</p>
          ) : t.role === "user" ? (
            <div key={i} className="ml-8 rounded-2xl rounded-br-sm bg-slate-900 px-3 py-2 text-[13px] text-white">{t.content}</div>
          ) : (
            <div key={i} className={`mr-2 rounded-2xl rounded-bl-sm border px-3 py-2 ${t.error ? "border-red-200 bg-red-50 text-red-800" : "border-slate-200 bg-white"}`}>
              {t.error ? <p className="text-[13px]">{t.content}</p> : <Markdown text={t.content} />}
              {t.tools && <ToolTrace tools={t.tools} />}
              {t.pending?.map((p) => (
                <div key={p.id} className="mt-2"><ActionCard action={p} onResolved={(s, r) => onResolved(p, s, r)} /></div>
              ))}
            </div>
          ),
        )}
        {busy && <div className="mr-2 animate-pulse rounded-2xl border border-slate-200 px-3 py-2 text-[13px] text-slate-400">Querying the database…</div>}
        <div ref={endRef} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(input); }} className="border-t border-slate-200 p-3">
        <div className="flex items-end gap-2">
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} placeholder="Ask about funnel, deals, cash, channels… or ask me to create tasks"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(input); } }}
            className="flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-[13px] focus:border-slate-500 focus:outline-none" />
          <button type="submit" disabled={busy || !input.trim()} className="rounded-lg bg-slate-900 p-2.5 text-white hover:bg-slate-700 disabled:opacity-40"><Send size={16} /></button>
        </div>
      </form>
    </aside>
  );
}
