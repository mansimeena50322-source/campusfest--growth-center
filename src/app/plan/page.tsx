"use client";
import { useState } from "react";
import { Plus, Trash2, Undo2 } from "lucide-react";
import { send, useApi, useApp } from "@/components/store";
import { Btn, Card, ErrorBox, Field, GroupDot, Loading, Table, Tag, fmtDay, inputCls, inr } from "@/components/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const TEAM = ["Riya Kapoor", "Kabir Shah", "Meera Iyer", "Arjun Verma", "Nisha Rao"];
const STATUSES = ["todo", "in_progress", "blocked", "done"];
const PRIORITIES = ["low", "medium", "high", "urgent"];
const VERDICT: Record<string, string> = { double_down: "Double down", test_first: "Test first", reject: "Reject" };

function Initiatives() {
  const { version, bump, asOf } = useApp();
  const { data, error } = useApi("/api/initiatives", [version]);
  const [err, setErr] = useState<string | null>(null);
  async function upd(id: string, patch: any) {
    try {
      await send("/api/initiatives", "POST", { asOf, id, ...patch });
      bump();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <Card title="Growth initiatives: the five ranked bets" sub="From the strategy deck (Cash-ICE-S ranking). Budgets are planning assumptions [S]. Edits save immediately.">
      {err && <ErrorBox error={err} />}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
        {data.initiatives.map((i: any) => (
          <div key={i.id} className={`flex flex-col gap-2 rounded-lg border p-3 ${i.verdict === "reject" ? "border-red-200 bg-red-50/40" : "border-slate-200"}`}>
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-500">#{i.bet_rank ?? "—"} · {i.id}</span>
              <span className={`rounded px-1.5 py-px font-semibold ${i.verdict === "double_down" ? "bg-teal-50 text-teal-800" : i.verdict === "reject" ? "bg-red-50 text-red-800" : "bg-amber-50 text-amber-900"}`}>{VERDICT[i.verdict] ?? i.verdict}</span>
            </div>
            <p className="text-sm font-semibold text-slate-900">{i.name}</p>
            <p className="text-xs text-slate-600">{i.kpi}</p>
            <div className="grid grid-cols-2 gap-1.5">
              <select className={`${inputCls} text-xs`} value={i.status} onChange={(e) => upd(i.id, { status: e.target.value })}>{["planned", "active", "paused", "stopped", "done"].map((s) => <option key={s}>{s}</option>)}</select>
              <select className={`${inputCls} text-xs`} value={i.owner ?? ""} onChange={(e) => upd(i.id, { owner: e.target.value })}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select>
            </div>
            <label className="flex items-center gap-1 text-xs text-slate-600">Budget <Tag kind="S" short />
              <input type="number" defaultValue={i.budget_inr} onBlur={(e) => Number(e.target.value) !== i.budget_inr && upd(i.id, { budget_inr: Number(e.target.value) })} className={`${inputCls} w-24 text-xs`} />
            </label>
            <p className="text-[11px] text-slate-500">{i.notes}</p>
            <p className="mt-auto text-xs text-slate-600">Tasks {i.tasks_done}/{i.tasks_total} done · campaigns {(i.linked_campaign_ids ?? []).join(", ")}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function Tasks() {
  const { version, bump, asOf } = useApp();
  const { data, error } = useApi("/api/tasks", [version]);
  const { data: ini } = useApi("/api/initiatives", [version]);
  const [filter, setFilter] = useState("open");
  const [adding, setAdding] = useState(false);
  const [nt, setNt] = useState<any>({ title: "", owner: "Riya Kapoor", due_date: asOf, priority: "medium", initiative_id: "", opportunity_id: "" });
  const [err, setErr] = useState<string | null>(null);
  async function patch(id: number, f: any) {
    try {
      await send("/api/tasks", "PATCH", { asOf, id, ...f });
      bump();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  async function del(id: number) {
    try {
      await send(`/api/tasks?id=${id}`, "DELETE");
      bump();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  async function create() {
    try {
      await send("/api/tasks", "POST", { asOf, ...nt, initiative_id: nt.initiative_id || null, opportunity_id: nt.opportunity_id || null });
      setAdding(false);
      setNt({ ...nt, title: "" });
      bump();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const tasks = data.tasks.filter((t: any) => filter === "all" || (filter === "open" ? t.status !== "done" : t.status === filter));
  const overdue = (t: any) => t.status !== "done" && t.due_date && t.due_date < asOf;
  return (
    <Card title="Tasks & action items" sub={`Live records (not time-travelled). Tasks the copilot or alerts propose appear here once you confirm them. "Overdue" is relative to the as-of date.`}
      right={<div className="flex gap-2">
        <select className={`${inputCls} text-xs`} value={filter} onChange={(e) => setFilter(e.target.value)}><option value="open">Open</option><option value="all">All</option>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        <Btn size="sm" kind="primary" onClick={() => setAdding(!adding)}><Plus size={14} /> New task</Btn></div>}>
      {err && <ErrorBox error={err} />}
      {adding && (
        <div className="mb-3 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-6">
          <div className="md:col-span-2"><Field label="Title"><input className={inputCls} value={nt.title} onChange={(e) => setNt({ ...nt, title: e.target.value })} /></Field></div>
          <Field label="Owner"><select className={inputCls} value={nt.owner} onChange={(e) => setNt({ ...nt, owner: e.target.value })}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Due"><input type="date" className={inputCls} value={nt.due_date} onChange={(e) => setNt({ ...nt, due_date: e.target.value })} /></Field>
          <Field label="Priority"><select className={inputCls} value={nt.priority} onChange={(e) => setNt({ ...nt, priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Initiative"><select className={inputCls} value={nt.initiative_id} onChange={(e) => setNt({ ...nt, initiative_id: e.target.value })}><option value="">—</option>{ini?.initiatives?.map((i: any) => <option key={i.id} value={i.id}>{i.id} {i.name}</option>)}</select></Field>
          <Field label="Deal ID (optional)"><input className={inputCls} value={nt.opportunity_id} onChange={(e) => setNt({ ...nt, opportunity_id: e.target.value.toUpperCase() })} placeholder="O053" /></Field>
          <div className="self-end"><Btn kind="primary" onClick={create} disabled={!nt.title.trim()}>Save</Btn></div>
        </div>
      )}
      <Table head={["#", "Task", "Deal / initiative", "Owner", "Due", "Priority", "Status", "Source", ""]}>
        {tasks.map((t: any) => (
          <tr key={t.id} className={t.status === "done" ? "text-slate-400" : ""}>
            <td className="px-2 py-1.5 text-xs">{t.id}</td>
            <td className="max-w-[28rem] px-2 py-1.5"><span className={t.status === "done" ? "line-through" : "text-slate-900"}>{t.title}</span>{t.description && <span className="block text-xs text-slate-500">{t.description}</span>}</td>
            <td className="px-2 py-1.5 text-xs">{t.opportunity_id ? `${t.opportunity_id} ${t.brand_name ?? ""}` : ""}{t.initiative_id ? <span className="block text-slate-500">{t.initiative_id} {t.initiative_name}</span> : null}</td>
            <td className="px-2 py-1.5"><select className="rounded border border-slate-200 bg-transparent px-1 py-0.5 text-xs" value={t.owner ?? ""} onChange={(e) => patch(t.id, { owner: e.target.value })}>{[t.owner, ...TEAM.filter((x) => x !== t.owner)].filter(Boolean).map((x) => <option key={x}>{x}</option>)}</select></td>
            <td className={`px-2 py-1.5 text-xs ${overdue(t) ? "font-semibold text-red-700" : ""}`}>{fmtDay(t.due_date)}{overdue(t) ? " · overdue" : ""}</td>
            <td className="px-2 py-1.5"><select className="rounded border border-slate-200 bg-transparent px-1 py-0.5 text-xs" value={t.priority} onChange={(e) => patch(t.id, { priority: e.target.value })}>{PRIORITIES.map((p) => <option key={p}>{p}</option>)}</select></td>
            <td className="px-2 py-1.5"><select className="rounded border border-slate-200 bg-transparent px-1 py-0.5 text-xs" value={t.status} onChange={(e) => patch(t.id, { status: e.target.value })}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></td>
            <td className="px-2 py-1.5 text-[11px] text-slate-500">{t.source}</td>
            <td className="px-2 py-1.5"><button title="Delete task" onClick={() => del(t.id)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-700"><Trash2 size={14} /></button></td>
          </tr>
        ))}
      </Table>
      {tasks.length === 0 && <p className="py-4 text-center text-sm text-slate-500">No tasks in this view.</p>}
    </Card>
  );
}

function Budget() {
  const { asOf, version, bump } = useApp();
  const { data, error } = useApi(`/api/budget?asOf=${asOf}`, [version]);
  const [f, setF] = useState<any>({ from_campaign_id: "SC01", to_campaign_id: "SC02", amount_inr: 5000, reason: "Cold email produced 0 signed deals" });
  const [err, setErr] = useState<string | null>(null);
  async function move() {
    try {
      await send("/api/budget", "POST", { asOf, ...f, amount_inr: Number(f.amount_inr), effective_date: asOf });
      bump();
      setErr(null);
    } catch (e: any) {
      setErr(e.message);
    }
  }
  async function undo(id: number) {
    try {
      await send(`/api/budget?id=${id}`, "DELETE");
      bump();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  return (
    <Card title="Outreach budget by campaign" tag="S" sub={data.note}>
      <Table head={["Campaign", "Group", "Season plan", "Moved out", "Moved in", "Adjusted plan", "Remaining", "Spent to date", "Confirmed [A]", "₹ per ₹1 spent", "Cost per meeting"]}>
        {data.campaigns.map((b: any) => (
          <tr key={b.sponsor_campaign_id}>
            <td className="px-2 py-1.5">{b.campaign} <span className="text-xs text-slate-400">{b.sponsor_campaign_id}</span></td><td className="px-2 py-1.5"><GroupDot g={b.group} /></td>
            <td className="px-2 py-1.5">{inr(b.season_plan_inr)}</td><td className="px-2 py-1.5">{b.reallocated_out_inr ? `−${inr(b.reallocated_out_inr)}` : "—"}</td><td className="px-2 py-1.5">{b.reallocated_in_inr ? `+${inr(b.reallocated_in_inr)}` : "—"}</td>
            <td className="px-2 py-1.5 font-semibold">{inr(b.adjusted_plan_inr)}</td><td className="px-2 py-1.5">{inr(b.remaining_plan_inr)}</td><td className="px-2 py-1.5">{inr(b.spend_to_date_inr)}</td>
            <td className="px-2 py-1.5">{inr(b.confirmed_value_inr)}</td><td className="px-2 py-1.5">{b.confirmed_value_per_inr_spent ?? 0}</td><td className="px-2 py-1.5">{inr(b.cost_per_meeting_inr)}</td>
          </tr>
        ))}
      </Table>
      <div className="mt-3 grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 md:grid-cols-5">
        <Field label="From"><select className={inputCls} value={f.from_campaign_id} onChange={(e) => setF({ ...f, from_campaign_id: e.target.value })}>{data.campaigns.map((c: any) => <option key={c.sponsor_campaign_id} value={c.sponsor_campaign_id}>{c.campaign}</option>)}</select></Field>
        <Field label="To"><select className={inputCls} value={f.to_campaign_id} onChange={(e) => setF({ ...f, to_campaign_id: e.target.value })}>{data.campaigns.map((c: any) => <option key={c.sponsor_campaign_id} value={c.sponsor_campaign_id}>{c.campaign}</option>)}</select></Field>
        <Field label="Amount ₹"><input type="number" className={inputCls} value={f.amount_inr} onChange={(e) => setF({ ...f, amount_inr: e.target.value })} /></Field>
        <Field label="Reason"><input className={inputCls} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
        <div className="self-end"><Btn kind="primary" onClick={move}>Reallocate from {fmtDay(asOf)}</Btn></div>
      </div>
      {err && <div className="mt-2"><ErrorBox error={err} /></div>}
      {data.moves.length > 0 && (
        <div className="mt-3">
          <p className="mb-1 text-xs font-medium text-slate-600">Reallocations effective by this date</p>
          <ul className="space-y-1 text-sm">{data.moves.map((m: any) => (
            <li key={m.id} className="flex items-center gap-2">#{m.id} {inr(m.amount_inr)} {m.from_campaign_id} → {m.to_campaign_id} from {fmtDay(m.effective_date)} · <span className="text-xs text-slate-500">{m.reason} ({m.source})</span>
              <button onClick={() => undo(m.id)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900"><Undo2 size={12} /> undo</button></li>
          ))}</ul>
        </div>
      )}
    </Card>
  );
}

export default function PlanPage() {
  const { showSim } = useApp();
  return (
    <div className="space-y-4">
      <Initiatives />
      <Tasks />
      {showSim ? <Budget /> : <div className="rounded-xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">The simulated budget is hidden. Turn on the toggle in the header to show it.</div>}
    </div>
  );
}
