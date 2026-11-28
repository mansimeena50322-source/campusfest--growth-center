"use client";
import { useEffect, useMemo, useState } from "react";
import { MessageSquare, Plus, X } from "lucide-react";
import { send, useApi, useApp } from "@/components/store";
import { Btn, Card, ErrorBox, Field, GroupDot, Loading, StagePill, Table, Tag, fmtDate, fmtDay, inputCls, inr, lakh, stageLabel } from "@/components/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
const STAGES = ["prospecting", "contacted", "proposal_sent", "negotiating", "partner_confirmed", "lost", "withdrawn"];
const TEAM = ["Riya Kapoor", "Kabir Shah", "Meera Iyer", "Arjun Verma", "Nisha Rao"];

function StageForm({ deal, onDone }: { deal: any; onDone: () => void }) {
  const { asOf, bump } = useApp();
  const [stage, setStage] = useState(deal.stage === "negotiating" ? "partner_confirmed" : deal.stage);
  const [date, setDate] = useState(asOf);
  const [value, setValue] = useState<string>(String(deal.proposed_value_inr ?? ""));
  const [owner, setOwner] = useState(deal.owner ?? "");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setErr(null);
    try {
      await send("/api/deals", "PATCH", {
        asOf, opportunity_id: deal.opportunity_id, stage, effective_at: date, owner_name: owner, note,
        ...(stage === "partner_confirmed" ? { confirmed_value_inr: Number(value) } : { proposed_value_inr: Number(value) }),
      });
      bump();
      onDone();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <p className="text-xs font-semibold text-slate-700">Move stage. This saves a new dated version and leaves the original data untouched.</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="New stage"><select className={inputCls} value={stage} onChange={(e) => setStage(e.target.value)}>{STAGES.map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}</select></Field>
        <Field label="Effective date"><input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={stage === "partner_confirmed" ? "Confirmed value ₹" : "Proposed value ₹"}><input type="number" className={inputCls} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label="Owner"><select className={inputCls} value={owner} onChange={(e) => setOwner(e.target.value)}>{[owner, ...TEAM.filter((t) => t !== owner)].filter(Boolean).map((t) => <option key={t}>{t}</option>)}</select></Field>
      </div>
      <Field label="Note"><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. accepted fast-pay offer" /></Field>
      {err && <ErrorBox error={err} />}
      <Btn kind="primary" size="sm" disabled={busy} onClick={save}>Save stage change</Btn>
    </div>
  );
}

function TaskQuick({ deal, onDone }: { deal: any; onDone: () => void }) {
  const { asOf, bump } = useApp();
  const due = new Date(Date.parse(asOf + "T00:00:00Z") + 7 * 86400000).toISOString().slice(0, 10);
  const [title, setTitle] = useState(`Follow up with ${deal.brand_name}`);
  const [owner, setOwner] = useState(deal.owner ?? "Riya Kapoor");
  const [d, setD] = useState(due);
  const [err, setErr] = useState<string | null>(null);
  async function save() {
    try {
      await send("/api/tasks", "POST", { asOf, title, owner, due_date: d, priority: "high", opportunity_id: deal.opportunity_id });
      bump();
      onDone();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
      <Field label="Task"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Owner"><select className={inputCls} value={owner} onChange={(e) => setOwner(e.target.value)}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Due"><input type="date" className={inputCls} value={d} onChange={(e) => setD(e.target.value)} /></Field>
      </div>
      {err && <ErrorBox error={err} />}
      <Btn kind="primary" size="sm" onClick={save}>Create task</Btn>
    </div>
  );
}

function DealDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { asOf, version, showSim, bump, askCopilot } = useApp();
  const { data: d, error } = useApi(`/api/deal?asOf=${asOf}&id=${encodeURIComponent(id)}`, [version]);
  const [mode, setMode] = useState<"none" | "stage" | "task">("none");
  const [perr, setPerr] = useState<string | null>(null);
  async function logPay(mid: string, event: string) {
    try {
      await send("/api/payments", "POST", { asOf, milestone_id: mid, event, event_at: asOf });
      bump();
    } catch (e: any) {
      setPerr(e.message);
    }
  }
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-slate-900/20" onClick={onClose}>
      <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <p className="text-xs text-slate-500">{id} · as of {fmtDate(asOf)}</p>
            <h2 className="text-lg font-semibold text-slate-900">{d?.deal?.brand_name ?? "…"}</h2>
            {d?.deal && <p className="text-sm text-slate-600">{d.deal.opportunity_name}</p>}
          </div>
          <button onClick={onClose} className="rounded p-1.5 text-slate-500 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {error && <div className="mt-3"><ErrorBox error={error} /></div>}
        {d?.deal && (
          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
              <div><p className="text-xs text-slate-500">Stage <Tag kind="A" short /></p><StagePill stage={d.deal.stage} /></div>
              <div><p className="text-xs text-slate-500">Days in stage</p><p className="font-semibold">{d.deal.days_in_stage}</p></div>
              <div><p className="text-xs text-slate-500">Proposed / confirmed</p><p className="font-semibold">{inr(d.deal.proposed_value_inr)} / {inr(d.deal.confirmed_value_inr)}</p></div>
              <div><p className="text-xs text-slate-500">Origin</p><p><GroupDot g={d.deal.group} /> <span className="text-xs">{d.deal.campaign ?? "—"}</span></p></div>
              <div><p className="text-xs text-slate-500">Owner</p><p>{d.deal.owner}</p></div>
              <div><p className="text-xs text-slate-500">Support</p><p>{d.deal.support_type}</p></div>
              <div><p className="text-xs text-slate-500">Industry</p><p>{d.deal.industry}</p></div>
              <div><p className="text-xs text-slate-500">Brand qualification</p><p>{d.qualification?.qualification_status ?? "—"}</p></div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn size="sm" kind={mode === "stage" ? "primary" : "secondary"} onClick={() => setMode(mode === "stage" ? "none" : "stage")}>Move stage</Btn>
              <Btn size="sm" kind={mode === "task" ? "primary" : "secondary"} onClick={() => setMode(mode === "task" ? "none" : "task")}>Add task</Btn>
              <Btn size="sm" kind="ghost" onClick={() => askCopilot(`Summarise deal ${id} and recommend the next step.`)}><MessageSquare size={12} /> Ask copilot</Btn>
            </div>
            {mode === "stage" && <StageForm deal={d.deal} onDone={() => setMode("none")} />}
            {mode === "task" && <TaskQuick deal={d.deal} onDone={() => setMode("none")} />}

            <Card title="Stage history (versions visible at this date)" tag="A">
              <Table head={["Effective", "Stage", "Proposed", "Confirmed", "Owner", "Source"]}>
                {d.versions.map((v: any) => (
                  <tr key={v.history_id}><td className="px-2 py-1 text-xs">{v.effective_at}</td><td className="px-2 py-1"><StagePill stage={v.stage} /></td><td className="px-2 py-1">{inr(v.proposed_value_inr)}</td><td className="px-2 py-1">{inr(v.confirmed_value_inr)}</td><td className="px-2 py-1 text-xs">{v.owner_name}</td><td className="px-2 py-1 text-xs">{v.source === "dataset" ? v.history_id : `app · ${v.note ?? ""}`}</td></tr>
                ))}
              </Table>
            </Card>

            {showSim && (
              <Card title="Payment milestones" tag="S" sub="Simulated: 50% due 7 days after signing, 50% due at T-14. Logging a payment overrides the simulation for that milestone.">
                {perr && <ErrorBox error={perr} />}
                {d.payments.length === 0 ? <p className="text-sm text-slate-500">No milestones. Only confirmed cash deals are invoiced.</p> : (
                  <Table head={["Milestone", "Amount", "Due", "Status", "Paid", "Profile", "Log"]}>
                    {d.payments.map((p: any) => (
                      <tr key={p.milestone_id}>
                        <td className="px-2 py-1 text-xs">{p.milestone_id}</td><td className="px-2 py-1">{inr(p.amount_inr)}</td><td className="px-2 py-1 text-xs">{fmtDay(p.due_at)}</td>
                        <td className="px-2 py-1 text-xs font-semibold">{p.status}</td><td className="px-2 py-1 text-xs">{p.status === "paid" ? fmtDay(p.paid_at) : "—"}</td>
                        <td className="px-2 py-1 text-xs">{p.override_event ? `logged: ${p.override_event}` : p.payer_profile}</td>
                        <td className="px-2 py-1">
                          {p.status !== "paid" && p.status !== "cancelled" && p.status !== "refunded" ? <Btn size="sm" onClick={() => logPay(p.milestone_id, "paid")}>Mark paid {fmtDay(asOf)}</Btn>
                            : p.override_event ? <Btn size="sm" kind="ghost" onClick={() => logPay(p.milestone_id, "unpaid")}>Undo</Btn> : null}
                        </td>
                      </tr>
                    ))}
                  </Table>
                )}
              </Card>
            )}

            <Card title="Linked tasks">
              {d.tasks.length === 0 ? <p className="text-sm text-slate-500">No tasks yet.</p> : (
                <ul className="space-y-1 text-sm">{d.tasks.map((t: any) => <li key={t.id}>#{t.id} {t.title} · <span className="text-xs text-slate-500">{t.owner} · due {fmtDay(t.due_date)} · {t.status}</span></li>)}</ul>
              )}
            </Card>

            <Card title={`Brand interactions (${d.interactions.length})`} tag="A">
              <Table head={["When", "Campaign", "Event", "Outcome", "Contact"]}>
                {d.interactions.map((r: any) => (
                  <tr key={r.interaction_id}><td className="px-2 py-1 text-xs">{r.occurred_at.slice(0, 16)}</td><td className="px-2 py-1 text-xs">{r.campaign_name}</td><td className="px-2 py-1 text-xs">{r.event_type}</td><td className="px-2 py-1 text-xs">{r.outcome}</td><td className="px-2 py-1 text-xs">{r.contact_name}</td></tr>
                ))}
              </Table>
              <p className="mt-2 text-xs text-slate-500">Contacts on file: {d.contacts.map((c: any) => `${c.contact_name} (${c.job_title})`).join(", ")}</p>
            </Card>
          </div>
        )}
      </div>
    </div>
  );
}

function NewDeal({ onDone }: { onDone: () => void }) {
  const { asOf, bump } = useApp();
  const { data: meta } = useApi("/api/meta");
  const [f, setF] = useState<any>({ brand_id: "", new_brand_name: "", industry: "Food and beverage", sponsor_campaign_id: "SC02", support_type: "cash", proposed_value_inr: 100000, owner_name: "Riya Kapoor", stage: "prospecting", created_at: asOf });
  const [err, setErr] = useState<string | null>(null);
  const set = (k: string, v: any) => setF((x: any) => ({ ...x, [k]: v }));
  async function save() {
    try {
      const body = { ...f, asOf, proposed_value_inr: Number(f.proposed_value_inr) };
      if (body.brand_id) delete body.new_brand_name;
      await send("/api/deals", "POST", body);
      bump();
      onDone();
    } catch (e: any) {
      setErr(e.message);
    }
  }
  return (
    <Card title="New deal" right={<button onClick={onDone} className="text-slate-500"><X size={16} /></button>}>
      <div className="grid gap-2 md:grid-cols-4">
        <Field label="Existing brand"><select className={inputCls} value={f.brand_id} onChange={(e) => set("brand_id", e.target.value)}>
          <option value="">— New brand —</option>{meta?.brands?.map((b: any) => <option key={b.brand_id} value={b.brand_id}>{b.brand_name} ({b.brand_id})</option>)}</select></Field>
        {!f.brand_id && <Field label="New brand name"><input className={inputCls} value={f.new_brand_name} onChange={(e) => set("new_brand_name", e.target.value)} placeholder="e.g. Mumbai Masala Co" /></Field>}
        {!f.brand_id && <Field label="Industry"><select className={inputCls} value={f.industry} onChange={(e) => set("industry", e.target.value)}>{["Food and beverage", "Consumer products", "Personal care", "Mobility", "Media", "Education"].map((x) => <option key={x}>{x}</option>)}</select></Field>}
        <Field label="Source campaign"><select className={inputCls} value={f.sponsor_campaign_id} onChange={(e) => set("sponsor_campaign_id", e.target.value)}>{meta?.campaigns?.map((c: any) => <option key={c.sponsor_campaign_id} value={c.sponsor_campaign_id}>{c.campaign_name} ({c.channel_group})</option>)}</select></Field>
        <Field label="Support"><select className={inputCls} value={f.support_type} onChange={(e) => set("support_type", e.target.value)}><option value="cash">cash</option><option value="in_kind">in_kind</option></select></Field>
        <Field label="Proposed value ₹"><input type="number" className={inputCls} value={f.proposed_value_inr} onChange={(e) => set("proposed_value_inr", e.target.value)} /></Field>
        <Field label="Stage"><select className={inputCls} value={f.stage} onChange={(e) => set("stage", e.target.value)}>{STAGES.slice(0, 5).map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}</select></Field>
        <Field label="Owner"><select className={inputCls} value={f.owner_name} onChange={(e) => set("owner_name", e.target.value)}>{TEAM.map((t) => <option key={t}>{t}</option>)}</select></Field>
        <Field label="Created on"><input type="date" className={inputCls} value={f.created_at} onChange={(e) => set("created_at", e.target.value)} /></Field>
      </div>
      {err && <div className="mt-2"><ErrorBox error={err} /></div>}
      <div className="mt-3"><Btn kind="primary" onClick={save}>Create deal</Btn></div>
    </Card>
  );
}

export default function DealsPage() {
  const { asOf, version } = useApp();
  const { data, error, loading } = useApi(`/api/deals?asOf=${asOf}`, [version]);
  const [q, setQ] = useState("");
  const [stage, setStage] = useState("");
  const [group, setGroup] = useState("");
  const [owner, setOwner] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    const id = new URL(window.location.href).searchParams.get("id");
    if (id) setOpen(id);
  }, []);
  const rows = useMemo(() => (data?.deals ?? []).filter((r: any) =>
    (!q || `${r.opportunity_id} ${r.brand_name} ${r.campaign}`.toLowerCase().includes(q.toLowerCase())) &&
    (!stage || r.stage === stage) && (!group || r.group === group) && (!owner || r.owner === owner)), [data, q, stage, group, owner]);
  const owners = useMemo(() => [...new Set((data?.deals ?? []).map((r: any) => r.owner).filter(Boolean))] as string[], [data]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const total = rows.reduce((s: number, r: any) => s + (r.stage === "partner_confirmed" ? r.confirmed_value_inr : 0), 0);
  return (
    <div className={`space-y-4 ${loading ? "opacity-60" : ""}`}>
      {creating && <NewDeal onDone={() => setCreating(false)} />}
      <Card title={`Deals at ${fmtDate(asOf)}`} tag="A" sub="Click a row to see its history, move its stage, log payments or add tasks. Deals created after this date are hidden."
        right={<Btn kind="primary" size="sm" onClick={() => setCreating(true)}><Plus size={14} /> New deal</Btn>}>
        <div className="mb-3 flex flex-wrap gap-2">
          <input className={inputCls} placeholder="Search ID, brand, campaign" value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={inputCls} value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All stages</option>{STAGES.map((s) => <option key={s} value={s}>{stageLabel(s)}</option>)}</select>
          <select className={inputCls} value={group} onChange={(e) => setGroup(e.target.value)}><option value="">Warm + cold</option><option value="warm">Warm</option><option value="cold">Cold</option><option value="other">Other</option></select>
          <select className={inputCls} value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">All owners</option>{owners.map((o) => <option key={o}>{o}</option>)}</select>
          <span className="self-center text-xs text-slate-500">{rows.length} deals · confirmed {lakh(total)} in view</span>
        </div>
        <Table head={["ID", "Brand", "Group", "Campaign", "Stage", "Days in stage", "Proposed", "Confirmed", "Owner", "Collected [S]"]}>
          {rows.map((r: any) => (
            <tr key={r.opportunity_id} onClick={() => setOpen(r.opportunity_id)} className="cursor-pointer hover:bg-slate-50">
              <td className="px-2 py-1.5 font-medium text-sky-800">{r.opportunity_id}{r.source === "app" && <span className="ml-1 rounded bg-sky-50 px-1 text-[10px] text-sky-700">app</span>}</td>
              <td className="px-2 py-1.5">{r.brand_name}</td><td className="px-2 py-1.5"><GroupDot g={r.group} /></td>
              <td className="px-2 py-1.5 text-xs text-slate-600">{r.campaign ?? "—"}</td><td className="px-2 py-1.5"><StagePill stage={r.stage} /></td>
              <td className={`px-2 py-1.5 ${r.stage === "negotiating" && r.days_in_stage > 6 ? "font-semibold text-red-700" : ""}`}>{r.days_in_stage ?? "—"}</td>
              <td className="px-2 py-1.5">{inr(r.proposed_value_inr)}</td><td className="px-2 py-1.5">{r.confirmed_value_inr ? inr(r.confirmed_value_inr) : "—"}</td>
              <td className="px-2 py-1.5 text-xs">{r.owner}</td><td className="px-2 py-1.5 text-xs">{r.support_type === "cash" && r.stage === "partner_confirmed" ? inr(r.collected_inr_sim) : r.support_type === "in_kind" ? "in-kind" : "—"}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {open && <DealDrawer id={open} onClose={() => { setOpen(null); window.history.replaceState(null, "", "/deals"); }} />}
    </div>
  );
}
